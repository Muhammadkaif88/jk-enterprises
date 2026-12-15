export const VALID_FUNDING_TYPES = [
  "Bank Loan",
  "Personal Hand Loan (Kadam)",
  "Credit Line"
];

export const VALID_REPAYMENT_MODES = [
  "Monthly EMI",
  "Lump Sum",
  "Flexible"
];

export const DEFAULT_LOAN_ALERT_SETTINGS = {
  enabled: true,
  defaultAlertDaysBefore: 5,
  enableEmiReminders: true,
  enableDueDateReminders: true,
  enableOverdueAlerts: true
};

export function normalizeLoanAlertSettings(raw = {}) {
  const daysRaw = raw?.defaultAlertDaysBefore;
  const days =
    daysRaw === undefined || daysRaw === null || daysRaw === ""
      ? DEFAULT_LOAN_ALERT_SETTINGS.defaultAlertDaysBefore
      : Math.max(0, Math.min(90, Math.round(Number(daysRaw) || 0)));

  return {
    enabled: raw?.enabled !== false,
    defaultAlertDaysBefore: days,
    enableEmiReminders: raw?.enableEmiReminders !== false,
    enableDueDateReminders: raw?.enableDueDateReminders !== false,
    enableOverdueAlerts: raw?.enableOverdueAlerts !== false
  };
}

function parseIsoDateUtc(isoDate) {
  const [y, m, d] = String(isoDate).slice(0, 10).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function diffDaysIso(fromIso, toIso) {
  return Math.round((parseIsoDateUtc(toIso) - parseIsoDateUtc(fromIso)) / (1000 * 60 * 60 * 24));
}

function clampDayDate(year, monthIndexZero, day) {
  const daysInMonth = new Date(Date.UTC(year, monthIndexZero + 1, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(day, daysInMonth));
  return `${year}-${String(monthIndexZero + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/**
 * Computes derived balance and status fields for a loan record based on today's date.
 */
export function computeLoanState(loan, todayStr = new Date().toISOString().slice(0, 10)) {
  const principalAmount = Math.max(0, Number(loan.principalAmount || 0));
  const principalRepaid = Math.max(0, Number(loan.principalRepaid || 0));
  const interestPaid = Math.max(0, Number(loan.interestPaid || 0));
  const principalRemaining = Math.max(0, Number((principalAmount - principalRepaid).toFixed(2)));
  const totalRepaid = Number((principalRepaid + interestPaid).toFixed(2));
  const isInterestFree = Boolean(loan.isInterestFree) || Number(loan.interestRate || 0) === 0;
  const interestRate = isInterestFree ? 0 : Math.max(0, Number(loan.interestRate || 0));
  const dueDate = String(loan.dueDate || "").slice(0, 10);

  let status = "Active";
  if (principalAmount > 0 && principalRemaining <= 0) {
    status = "Closed";
  } else if (principalAmount === 0 && loan.status === "Closed") {
    status = "Closed";
  } else if (dueDate && dueDate < todayStr && principalRemaining > 0) {
    status = "Overdue";
  } else if (principalRepaid > 0) {
    status = "Partially Paid";
  }

  return {
    principalAmount,
    principalRepaid,
    interestPaid,
    principalRemaining,
    totalRepaid,
    isInterestFree,
    interestRate,
    status
  };
}

/**
 * Computes upcoming/overdue Monthly EMI and Final Loan Payment Ending notifications/alerts.
 */
export function computeLoanAlerts(
  loans = [],
  repayments = [],
  rawAlertSettings = {},
  todayStr = new Date().toISOString().slice(0, 10)
) {
  const settings = normalizeLoanAlertSettings(rawAlertSettings);
  if (!settings.enabled) {
    return [];
  }

  const [todayYear, todayMonth] = todayStr.split("-").map(Number);
  const currentMonthPrefix = todayStr.slice(0, 7);
  const alerts = [];

  for (const rawLoan of loans) {
    if (!rawLoan || rawLoan.isDeleted) continue;
    if (rawLoan.alertEnabled === false) continue;

    const state = computeLoanState(rawLoan, todayStr);
    if (state.status === "Closed" || state.principalRemaining <= 0) continue;

    const leadDays =
      rawLoan.alertDaysBefore !== null &&
      rawLoan.alertDaysBefore !== undefined &&
      rawLoan.alertDaysBefore !== ""
        ? Math.max(0, Math.min(90, Number(rawLoan.alertDaysBefore)))
        : settings.defaultAlertDaysBefore;

    const dueDate = String(rawLoan.dueDate || "").slice(0, 10);

    // 1. Loan payment ending / final due date alerts
    if (dueDate) {
      const daysUntilDue = diffDaysIso(todayStr, dueDate);
      if (daysUntilDue < 0 && settings.enableOverdueAlerts) {
        const overdueDays = Math.abs(daysUntilDue);
        alerts.push({
          id: `LOAN-DUE-OVERDUE-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "loan_due_overdue",
          severity: "danger",
          daysDiff: daysUntilDue,
          dueDate,
          amountDue: state.principalRemaining,
          title: `Loan Overdue (${overdueDays}d): ${rawLoan.lenderName}`,
          message: `Final payment ended on ${dueDate}. Remaining balance: ₹${state.principalRemaining.toLocaleString("en-IN")}.`
        });
      } else if (daysUntilDue === 0 && settings.enableDueDateReminders) {
        alerts.push({
          id: `LOAN-DUE-TODAY-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "loan_due_today",
          severity: "danger",
          daysDiff: 0,
          dueDate,
          amountDue: state.principalRemaining,
          title: `Loan Ending Today: ${rawLoan.lenderName}`,
          message: `Final loan payment date is today (${dueDate}). Remaining: ₹${state.principalRemaining.toLocaleString("en-IN")}.`
        });
      } else if (daysUntilDue > 0 && daysUntilDue <= leadDays && settings.enableDueDateReminders) {
        alerts.push({
          id: `LOAN-DUE-SOON-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "loan_due_upcoming",
          severity: "warning",
          daysDiff: daysUntilDue,
          dueDate,
          amountDue: state.principalRemaining,
          title: `Loan Ending in ${daysUntilDue} day${daysUntilDue === 1 ? "" : "s"}: ${rawLoan.lenderName}`,
          message: `Payment due ${dueDate} (${rawLoan.fundingType}). Remaining: ₹${state.principalRemaining.toLocaleString("en-IN")}.`
        });
      }
    }

    // 2. Monthly EMI date reminders
    const emiDay = Number(rawLoan.emiDay || 0);
    if (
      settings.enableEmiReminders &&
      rawLoan.repaymentMode === "Monthly EMI" &&
      emiDay >= 1 &&
      emiDay <= 31
    ) {
      const startDate = String(rawLoan.startDate || "").slice(0, 10);
      const paidThisMonth = repayments.some(
        (rep) =>
          Number(rep.loanId) === Number(rawLoan.id) &&
          String(rep.paymentDate || "").slice(0, 7) === currentMonthPrefix
      );

      const currentMonthEmiDate = clampDayDate(todayYear, todayMonth - 1, emiDay);
      const nextMonthDate = new Date(Date.UTC(todayYear, todayMonth, 1));
      const nextMonthEmiDate = clampDayDate(
        nextMonthDate.getUTCFullYear(),
        nextMonthDate.getUTCMonth(),
        emiDay
      );

      const emiDueDate =
        paidThisMonth || (startDate && currentMonthEmiDate < startDate)
          ? nextMonthEmiDate
          : currentMonthEmiDate;

      const daysUntilEmi = diffDaysIso(todayStr, emiDueDate);
      const emiAmountDue =
        Number(rawLoan.emiAmount || 0) > 0
          ? Math.min(Number(rawLoan.emiAmount), state.principalRemaining)
          : state.principalRemaining;

      if (daysUntilEmi < 0 && !paidThisMonth && settings.enableOverdueAlerts) {
        alerts.push({
          id: `LOAN-EMI-OVERDUE-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "emi_overdue",
          severity: "danger",
          daysDiff: daysUntilEmi,
          dueDate: emiDueDate,
          amountDue: emiAmountDue,
          title: `EMI Overdue (${Math.abs(daysUntilEmi)}d): ${rawLoan.lenderName}`,
          message: `Monthly EMI due ${emiDueDate} has not been recorded yet. Expected EMI: ₹${emiAmountDue.toLocaleString("en-IN")}.`
        });
      } else if (daysUntilEmi === 0 && !paidThisMonth) {
        alerts.push({
          id: `LOAN-EMI-TODAY-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "emi_due_today",
          severity: "danger",
          daysDiff: 0,
          dueDate: emiDueDate,
          amountDue: emiAmountDue,
          title: `Monthly EMI Due Today: ${rawLoan.lenderName}`,
          message: `EMI due today (${emiDueDate}). Amount: ₹${emiAmountDue.toLocaleString("en-IN")}.`
        });
      } else if (daysUntilEmi > 0 && daysUntilEmi <= leadDays) {
        alerts.push({
          id: `LOAN-EMI-SOON-${rawLoan.id}`,
          loanId: rawLoan.id,
          companyId: rawLoan.companyId,
          companyName: rawLoan.companyName,
          lenderName: rawLoan.lenderName,
          fundingType: rawLoan.fundingType,
          alertType: "emi_due_upcoming",
          severity: "warning",
          daysDiff: daysUntilEmi,
          dueDate: emiDueDate,
          amountDue: emiAmountDue,
          title: `EMI Due in ${daysUntilEmi} day${daysUntilEmi === 1 ? "" : "s"}: ${rawLoan.lenderName}`,
          message: `Upcoming monthly EMI on ${emiDueDate}. Amount: ₹${emiAmountDue.toLocaleString("en-IN")}.`
        });
      }
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === "danger" ? -1 : 1;
    }
    return a.daysDiff - b.daysDiff;
  });
}

/**
 * Calculates aggregate KPIs across scoped investors and loans.
 */
export function buildCapitalLoansSummary(investments = [], loans = [], todayStr = new Date().toISOString().slice(0, 10)) {
  const activeInvestments = investments.filter((inv) => !inv.isDeleted);
  const activeLoans = loans
    .filter((loan) => !loan.isDeleted)
    .map((loan) => ({ ...loan, ...computeLoanState(loan, todayStr) }));

  const totalOwnerInvestment = activeInvestments.reduce(
    (sum, inv) => sum + Number(inv.investedFund || 0),
    0
  );
  const totalOwnerReturned = activeInvestments.reduce(
    (sum, inv) => sum + Number(inv.returnedFund || 0),
    0
  );

  let totalLoansPrincipal = 0;
  let totalPrincipalRepaid = 0;
  let totalInterestPaid = 0;
  let totalRepaid = 0;
  let pendingLiability = 0;
  let activeLoanCount = 0;
  let overdueLoanCount = 0;
  let closedLoanCount = 0;
  let monthlyEmiCommitment = 0;

  for (const loan of activeLoans) {
    totalLoansPrincipal += loan.principalAmount;
    totalPrincipalRepaid += loan.principalRepaid;
    totalInterestPaid += loan.interestPaid;
    totalRepaid += loan.totalRepaid;
    pendingLiability += loan.principalRemaining;

    if (loan.status === "Closed") {
      closedLoanCount += 1;
    } else {
      activeLoanCount += 1;
      if (loan.status === "Overdue") {
        overdueLoanCount += 1;
      }
      if (loan.repaymentMode === "Monthly EMI" && Number(loan.emiAmount || 0) > 0) {
        monthlyEmiCommitment += Math.min(Number(loan.emiAmount || 0), loan.principalRemaining);
      }
    }
  }

  return {
    totalOwnerInvestment: Number(totalOwnerInvestment.toFixed(2)),
    totalOwnerReturned: Number(totalOwnerReturned.toFixed(2)),
    totalLoansPrincipal: Number(totalLoansPrincipal.toFixed(2)),
    totalPrincipalRepaid: Number(totalPrincipalRepaid.toFixed(2)),
    totalInterestPaid: Number(totalInterestPaid.toFixed(2)),
    totalRepaid: Number(totalRepaid.toFixed(2)),
    pendingLiability: Number(pendingLiability.toFixed(2)),
    activeLoanCount,
    overdueLoanCount,
    closedLoanCount,
    monthlyEmiCommitment: Number(monthlyEmiCommitment.toFixed(2))
  };
}
