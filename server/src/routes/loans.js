import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import { assertRecordInScope, getRequestedCompanyId, resolveCompany, scopeRecords } from "../services/companyScope.js";
import { recordAudit } from "../services/auditLog.js";
import {
  VALID_FUNDING_TYPES,
  VALID_REPAYMENT_MODES,
  buildCapitalLoansSummary,
  computeLoanAlerts,
  computeLoanState,
  normalizeLoanAlertSettings
} from "../services/loanCalculations.js";

export const loansRouter = Router();

const CAPITAL_READ_ROLES = new Set(["admin", "manager", "account-staff", "investor"]);

function requireCapitalRead(req, res, next) {
  return authorize("investor")(req, res, () => {
    const isAccountant = req.user?.staffCategory === "Accountant";
    if (!CAPITAL_READ_ROLES.has(req.userRole) && !isAccountant) {
      return res.status(403).json({
        message: `Role '${req.userRole}' cannot access Capital & Loans.`
      });
    }
    return next();
  });
}

function userCanAccessCompany(user, companyId) {
  if (!companyId) return false;
  if (user?.role === "admin") return true;
  const target = Number(companyId);
  const allowed = [user?.companyId, user?.secondaryCompanyId].map((id) => Number(id)).filter(Boolean);
  return allowed.includes(target);
}

function hydrateLoan(loan) {
  return {
    ...loan,
    ...computeLoanState(loan)
  };
}

// GET /api/loans -> scoped loans + repayments + Capital & Loans summary KPIs
loansRouter.get("/", requireCapitalRead, (req, res) => {
  const db = readDb();
  const companyId = getRequestedCompanyId(req);
  const fundingFilter = String(req.query.fundingType || "").trim();

  const activeLoans = (db.loans || []).filter((entry) => !entry.isDeleted);
  const scopedLoans = scopeRecords(activeLoans, companyId).map(hydrateLoan);
  const filteredLoans = fundingFilter
    ? scopedLoans.filter((loan) => loan.fundingType === fundingFilter)
    : scopedLoans;

  const activeLoanIds = new Set(scopedLoans.map((loan) => loan.id));
  const scopedRepayments = (db.loanRepayments || [])
    .filter((entry) => activeLoanIds.has(Number(entry.loanId)))
    .sort((a, b) => String(b.paymentDate || "").localeCompare(String(a.paymentDate || "")) || b.id - a.id);

  const activeInvestments = (db.investments || []).filter((entry) => !entry.isDeleted);
  const scopedInvestments = scopeRecords(activeInvestments, companyId);

  const summary = buildCapitalLoansSummary(scopedInvestments, scopedLoans);
  const alertSettings = normalizeLoanAlertSettings(db.systemSettings?.loanAlerts || {});
  const alerts = computeLoanAlerts(scopedLoans, scopedRepayments, alertSettings);

  res.json({
    loans: filteredLoans,
    repayments: scopedRepayments,
    summary,
    alerts,
    alertSettings
  });
});

// GET /api/loans/alerts -> urgent EMI & payment-ending alerts
loansRouter.get("/alerts", requireCapitalRead, (req, res) => {
  const db = readDb();
  const companyId = getRequestedCompanyId(req);
  const scopedLoans = scopeRecords((db.loans || []).filter((entry) => !entry.isDeleted), companyId).map(hydrateLoan);
  const activeLoanIds = new Set(scopedLoans.map((l) => l.id));
  const scopedRepayments = (db.loanRepayments || []).filter((r) => activeLoanIds.has(Number(r.loanId)));
  const alertSettings = normalizeLoanAlertSettings(db.systemSettings?.loanAlerts || {});
  const alerts = computeLoanAlerts(scopedLoans, scopedRepayments, alertSettings);

  res.json({ alerts, alertSettings });
});

// PUT /api/loans/alert-settings -> configure default EMI & payment-ending notification setup
loansRouter.put("/alert-settings", authorize("manager"), (req, res) => {
  const db = readDb();
  if (!db.systemSettings) db.systemSettings = {};
  const prevSettings = normalizeLoanAlertSettings(db.systemSettings.loanAlerts || {});
  const updatedSettings = normalizeLoanAlertSettings(req.body || {});
  db.systemSettings.loanAlerts = updatedSettings;

  const companyId = getRequestedCompanyId(req);
  const scopedLoans = scopeRecords((db.loans || []).filter((entry) => !entry.isDeleted), companyId).map(hydrateLoan);
  const activeLoanIds = new Set(scopedLoans.map((l) => l.id));
  const scopedRepayments = (db.loanRepayments || []).filter((r) => activeLoanIds.has(Number(r.loanId)));
  const alerts = computeLoanAlerts(scopedLoans, scopedRepayments, updatedSettings);

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: companyId === "all" ? null : Number(companyId),
    moduleKey: "investment",
    action: "manage_settings",
    recordType: "loan_alert_settings",
    recordId: "global",
    prevValue: prevSettings,
    newValue: updatedSettings,
    summary: `Updated loan & EMI alert settings (${updatedSettings.defaultAlertDaysBefore} days notice)`
  });

  writeDb(db);
  res.json({ alertSettings: updatedSettings, alerts });
});

// GET /api/loans/:id/repayments -> repayment history for a single loan
loansRouter.get("/:id/repayments", requireCapitalRead, (req, res) => {
  const db = readDb();
  const scopedCompanyId = getRequestedCompanyId(req);
  const loan = (db.loans || []).find((entry) => entry.id === Number(req.params.id) && !entry.isDeleted);
  if (!assertRecordInScope(res, loan, scopedCompanyId)) {
    return;
  }

  const repayments = (db.loanRepayments || [])
    .filter((entry) => Number(entry.loanId) === Number(loan.id))
    .sort((a, b) => String(b.paymentDate || "").localeCompare(String(a.paymentDate || "")) || b.id - a.id);

  res.json(repayments);
});

// POST /api/loans -> add Bank Loan / Personal Hand Loan (Kadam) / Credit Line
loansRouter.post("/", authorize("manager"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.loans)) db.loans = [];
  if (!Array.isArray(db.finance)) db.finance = [];
  if (!Array.isArray(db.accountingLedger)) db.accountingLedger = [];

  const scopedCompanyId = getRequestedCompanyId(req);
  const requestedBodyCompanyId = req.body.companyId
    ? Number(req.body.companyId)
    : scopedCompanyId !== "all"
      ? Number(scopedCompanyId)
      : null;

  if (!requestedBodyCompanyId) {
    return res.status(400).json({ message: "Select a valid company before adding a loan." });
  }
  if (!userCanAccessCompany(req.user, requestedBodyCompanyId)) {
    return res.status(403).json({ message: "Access denied for the selected company." });
  }

  const company = resolveCompany(db, requestedBodyCompanyId);
  if (!company) {
    return res.status(400).json({ message: "Select a valid company before adding a loan." });
  }

  const lenderName = String(req.body.lenderName || "").trim();
  if (!lenderName) {
    return res.status(400).json({ message: "Lender name is required." });
  }

  const principalAmount = Number(req.body.principalAmount);
  if (!Number.isFinite(principalAmount) || principalAmount <= 0) {
    return res.status(400).json({ message: "Principal amount must be greater than 0." });
  }

  const fundingType = VALID_FUNDING_TYPES.includes(req.body.fundingType)
    ? req.body.fundingType
    : "Personal Hand Loan (Kadam)";
  const repaymentMode = VALID_REPAYMENT_MODES.includes(req.body.repaymentMode)
    ? req.body.repaymentMode
    : "Flexible";

  const isInterestFree = Boolean(req.body.isInterestFree) || Number(req.body.interestRate || 0) === 0;
  const interestRate = isInterestFree ? 0 : Math.max(0, Number(req.body.interestRate || 0));
  const startDate = String(req.body.startDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const dueDate = req.body.dueDate ? String(req.body.dueDate).slice(0, 10) : "";
  const emiAmount = repaymentMode === "Monthly EMI" ? Math.max(0, Number(req.body.emiAmount || 0)) : 0;
  const emiDayRaw = req.body.emiDay ? Number(req.body.emiDay) : null;
  const emiDay = repaymentMode === "Monthly EMI" && emiDayRaw >= 1 && emiDayRaw <= 31 ? emiDayRaw : null;
  const alertEnabled = req.body.alertEnabled !== false;
  const alertDaysBefore =
    req.body.alertDaysBefore !== null && req.body.alertDaysBefore !== undefined && req.body.alertDaysBefore !== ""
      ? Math.max(0, Math.min(90, Number(req.body.alertDaysBefore)))
      : null;
  const paymentAccount = String(req.body.paymentAccount || "Bank").trim() || "Bank";
  const notes = String(req.body.notes || "").trim();

  // Log cash inflow as a non-P&L liability so Cash Balance rises without inflating P&L Income
  const financeEntry = {
    id: nextId(db.finance),
    companyId: company.id,
    companyName: company.name,
    transactionType: "liability_in",
    amount: principalAmount,
    description: `Loan Received (${fundingType}): ${lenderName}`,
    category: fundingType,
    paymentMethod: paymentAccount,
    vendor: lenderName,
    notes,
    entryDate: startDate,
    createdBy: req.user?.fullName || req.user?.email || "system",
    createdAt: new Date().toISOString()
  };
  db.finance.push(financeEntry);

  const loanId = nextId(db.loans);
  const newLoan = {
    id: loanId,
    companyId: company.id,
    companyName: company.name,
    fundingType,
    lenderName,
    principalAmount,
    interestRate,
    isInterestFree,
    startDate,
    dueDate,
    repaymentMode,
    emiAmount,
    emiDay,
    alertEnabled,
    alertDaysBefore,
    paymentAccount,
    principalRepaid: 0,
    interestPaid: 0,
    notes,
    financeDisbursementLogId: financeEntry.id,
    createdBy: req.user?.id || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const hydratedLoan = hydrateLoan(newLoan);
  db.loans.unshift(hydratedLoan);

  db.accountingLedger.unshift({
    id: nextId(db.accountingLedger),
    companyId: company.id,
    companyName: company.name,
    entryDate: startDate,
    reference: `LOAN-${loanId}`,
    partyName: lenderName,
    description: `Loan Principal Received (${fundingType})`,
    debit: 0,
    credit: principalAmount,
    paymentMethod: paymentAccount,
    sourceModule: "loans",
    createdBy: req.user?.id || null,
    createdAt: new Date().toISOString()
  });

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: company.id,
    moduleKey: "investment",
    action: "create",
    recordType: "company_loan",
    recordId: loanId,
    newValue: {
      fundingType,
      lenderName,
      principalAmount,
      interestRate,
      repaymentMode
    },
    summary: `Added ${fundingType} from ${lenderName} (${principalAmount})`
  });

  writeDb(db);
  res.status(201).json({ loan: hydratedLoan, financeEntry });
});

// PUT /api/loans/:id -> update loan metadata/terms
loansRouter.put("/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const scopedCompanyId = getRequestedCompanyId(req);
  const loan = (db.loans || []).find((entry) => entry.id === Number(req.params.id) && !entry.isDeleted);
  if (!assertRecordInScope(res, loan, scopedCompanyId)) {
    return;
  }

  const nextPrincipal =
    req.body.principalAmount !== undefined ? Number(req.body.principalAmount) : loan.principalAmount;
  if (!Number.isFinite(nextPrincipal) || nextPrincipal <= 0) {
    return res.status(400).json({ message: "Principal amount must be greater than 0." });
  }
  if (nextPrincipal < Number(loan.principalRepaid || 0)) {
    return res.status(400).json({
      message: "Principal amount cannot be less than the principal already repaid."
    });
  }

  const nextFundingType =
    req.body.fundingType && VALID_FUNDING_TYPES.includes(req.body.fundingType)
      ? req.body.fundingType
      : loan.fundingType;
  const nextRepaymentMode =
    req.body.repaymentMode && VALID_REPAYMENT_MODES.includes(req.body.repaymentMode)
      ? req.body.repaymentMode
      : loan.repaymentMode;

  const isInterestFree =
    req.body.isInterestFree !== undefined
      ? Boolean(req.body.isInterestFree) || Number(req.body.interestRate ?? loan.interestRate) === 0
      : req.body.interestRate !== undefined
        ? Number(req.body.interestRate) === 0
        : loan.isInterestFree;

  const prevSnapshot = {
    fundingType: loan.fundingType,
    lenderName: loan.lenderName,
    principalAmount: loan.principalAmount,
    dueDate: loan.dueDate,
    status: loan.status
  };

  Object.assign(loan, {
    fundingType: nextFundingType,
    lenderName: req.body.lenderName !== undefined ? String(req.body.lenderName).trim() || loan.lenderName : loan.lenderName,
    principalAmount: nextPrincipal,
    isInterestFree,
    interestRate: isInterestFree
      ? 0
      : req.body.interestRate !== undefined
        ? Math.max(0, Number(req.body.interestRate))
        : loan.interestRate,
    startDate: req.body.startDate !== undefined ? String(req.body.startDate).slice(0, 10) : loan.startDate,
    dueDate: req.body.dueDate !== undefined ? String(req.body.dueDate || "").slice(0, 10) : loan.dueDate,
    repaymentMode: nextRepaymentMode,
    emiAmount:
      nextRepaymentMode === "Monthly EMI"
        ? Math.max(0, Number(req.body.emiAmount ?? loan.emiAmount ?? 0))
        : 0,
    emiDay:
      nextRepaymentMode === "Monthly EMI"
        ? Number(req.body.emiDay ?? loan.emiDay) || null
        : null,
    alertEnabled: req.body.alertEnabled !== undefined ? req.body.alertEnabled !== false : loan.alertEnabled !== false,
    alertDaysBefore:
      req.body.alertDaysBefore !== undefined
        ? req.body.alertDaysBefore === null || req.body.alertDaysBefore === ""
          ? null
          : Math.max(0, Math.min(90, Number(req.body.alertDaysBefore)))
        : loan.alertDaysBefore ?? null,
    paymentAccount: req.body.paymentAccount !== undefined ? String(req.body.paymentAccount).trim() || loan.paymentAccount : loan.paymentAccount,
    notes: req.body.notes !== undefined ? String(req.body.notes) : loan.notes,
    updatedAt: new Date().toISOString()
  });

  Object.assign(loan, computeLoanState(loan));

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: loan.companyId,
    moduleKey: "investment",
    action: "edit",
    recordType: "company_loan",
    recordId: loan.id,
    prevValue: prevSnapshot,
    newValue: {
      fundingType: loan.fundingType,
      lenderName: loan.lenderName,
      principalAmount: loan.principalAmount,
      dueDate: loan.dueDate,
      status: loan.status
    },
    summary: `Updated ${loan.fundingType} (${loan.lenderName})`
  });

  writeDb(db);
  res.json(loan);
});

// DELETE /api/loans/:id -> soft-delete loan into Recycle Bin
loansRouter.delete("/:id", authorize("manager"), (req, res) => {
  const db = readDb();
  const scopedCompanyId = getRequestedCompanyId(req);
  const loan = (db.loans || []).find((entry) => entry.id === Number(req.params.id) && !entry.isDeleted);
  if (!assertRecordInScope(res, loan, scopedCompanyId)) {
    return;
  }

  loan.isDeleted = true;
  loan.deletedAt = new Date().toISOString();
  loan.deletedBy = req.user?.email || "system";

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: loan.companyId,
    moduleKey: "investment",
    action: "delete",
    recordType: "company_loan",
    recordId: loan.id,
    prevValue: { lenderName: loan.lenderName, principalAmount: loan.principalAmount },
    summary: `Moved ${loan.fundingType} (${loan.lenderName}) to Recycle Bin`
  });

  writeDb(db);
  res.status(204).send();
});

// POST /api/loans/:id/repay -> record principal + interest repayment & sync cash flow/P&L
loansRouter.post("/:id/repay", authorize("manager"), (req, res) => {
  const db = readDb();
  if (!Array.isArray(db.loanRepayments)) db.loanRepayments = [];
  if (!Array.isArray(db.finance)) db.finance = [];
  if (!Array.isArray(db.accountingLedger)) db.accountingLedger = [];

  const scopedCompanyId = getRequestedCompanyId(req);
  const loan = (db.loans || []).find((entry) => entry.id === Number(req.params.id) && !entry.isDeleted);
  if (!assertRecordInScope(res, loan, scopedCompanyId)) {
    return;
  }

  const currentState = computeLoanState(loan);
  const principalPaid = Math.max(0, Number(req.body.principalPaid || 0));
  const interestPaid = Math.max(0, Number(req.body.interestPaid || 0));

  if (principalPaid + interestPaid <= 0) {
    return res.status(400).json({ message: "Enter a principal or interest repayment amount greater than 0." });
  }
  if (principalPaid > currentState.principalRemaining + 0.001) {
    return res.status(400).json({
      message: `Principal repayment (${principalPaid}) cannot exceed remaining loan balance (${currentState.principalRemaining}).`
    });
  }

  const paymentMethod = String(req.body.paymentMethod || "Bank").trim() || "Bank";
  const paymentDate = String(req.body.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const referenceNo = String(req.body.referenceNo || "").trim();
  const notes = String(req.body.notes || "").trim();
  const actorLabel = req.user?.fullName || req.user?.email || "system";

  let financePrincipalEntry = null;
  let financeInterestEntry = null;

  // Principal repayment reduces Cash/Bank balance as a non-P&L liability outflow
  if (principalPaid > 0) {
    financePrincipalEntry = {
      id: nextId(db.finance),
      companyId: loan.companyId,
      companyName: loan.companyName,
      transactionType: "liability_out",
      amount: principalPaid,
      description: `Loan Principal Repaid (${loan.fundingType}): ${loan.lenderName}`,
      category: "Loan Principal Repayment",
      paymentMethod,
      vendor: loan.lenderName,
      notes,
      entryDate: paymentDate,
      createdBy: actorLabel,
      createdAt: new Date().toISOString()
    };
    db.finance.push(financePrincipalEntry);

    db.accountingLedger.unshift({
      id: nextId(db.accountingLedger),
      companyId: loan.companyId,
      companyName: loan.companyName,
      entryDate: paymentDate,
      reference: referenceNo || `LOAN-${loan.id}`,
      partyName: loan.lenderName,
      description: `Loan Principal Repayment (${loan.fundingType})`,
      debit: principalPaid,
      credit: 0,
      paymentMethod,
      sourceModule: "loans",
      createdBy: req.user?.id || null,
      createdAt: new Date().toISOString()
    });
  }

  // Only Interest is recorded as an Operating Expense in P&L
  if (interestPaid > 0) {
    financeInterestEntry = {
      id: nextId(db.finance),
      companyId: loan.companyId,
      companyName: loan.companyName,
      transactionType: "expense",
      amount: interestPaid,
      description: `Loan Interest Paid (${loan.fundingType}): ${loan.lenderName}`,
      category: "Loan Interest",
      paymentMethod,
      vendor: loan.lenderName,
      notes,
      entryDate: paymentDate,
      createdBy: actorLabel,
      createdAt: new Date().toISOString()
    };
    db.finance.push(financeInterestEntry);

    db.accountingLedger.unshift({
      id: nextId(db.accountingLedger),
      companyId: loan.companyId,
      companyName: loan.companyName,
      entryDate: paymentDate,
      reference: referenceNo || `LOAN-${loan.id}-INT`,
      partyName: loan.lenderName,
      description: `Loan Interest Expense (${loan.fundingType})`,
      debit: interestPaid,
      credit: 0,
      paymentMethod,
      sourceModule: "loans",
      createdBy: req.user?.id || null,
      createdAt: new Date().toISOString()
    });
  }

  const repayment = {
    id: nextId(db.loanRepayments),
    loanId: loan.id,
    companyId: loan.companyId,
    companyName: loan.companyName,
    principalPaid,
    interestPaid,
    totalPaid: Number((principalPaid + interestPaid).toFixed(2)),
    paymentMethod,
    referenceNo,
    paymentDate,
    notes,
    financePrincipalLogId: financePrincipalEntry?.id || null,
    financeInterestLogId: financeInterestEntry?.id || null,
    createdBy: req.user?.id || null,
    createdAt: new Date().toISOString()
  };
  db.loanRepayments.unshift(repayment);

  loan.principalRepaid = Number((Number(loan.principalRepaid || 0) + principalPaid).toFixed(2));
  loan.interestPaid = Number((Number(loan.interestPaid || 0) + interestPaid).toFixed(2));
  loan.updatedAt = new Date().toISOString();
  Object.assign(loan, computeLoanState(loan));

  recordAudit(db, {
    req,
    actor: req.user,
    companyId: loan.companyId,
    moduleKey: "investment",
    action: "edit",
    recordType: "loan_repayment",
    recordId: loan.id,
    newValue: {
      repaymentId: repayment.id,
      principalPaid,
      interestPaid,
      principalRemaining: loan.principalRemaining,
      status: loan.status
    },
    summary: `Recorded repayment of ${repayment.totalPaid} on ${loan.lenderName} loan (remaining ${loan.principalRemaining})`
  });

  writeDb(db);
  res.status(201).json({
    loan,
    repayment,
    financePrincipalEntry,
    financeInterestEntry
  });
});
