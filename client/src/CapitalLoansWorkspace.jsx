import ErpIcon from "./components/ErpIcon";
import { useMemo, useState } from "react";

const FUNDING_TYPES = [
  "Bank Loan",
  "Personal Hand Loan (Kadam)",
  "Credit Line"
];

const REPAYMENT_MODES = [
  "Monthly EMI",
  "Lump Sum",
  "Flexible"
];

const PAYMENT_ACCOUNTS = ["Bank", "Cash", "UPI"];

function statusBadgeClass(status) {
  switch (status) {
    case "Closed":
      return "loan-status-badge closed";
    case "Overdue":
      return "loan-status-badge overdue";
    case "Partially Paid":
      return "loan-status-badge partial";
    default:
      return "loan-status-badge active";
  }
}

export default function CapitalLoansWorkspace({
  investments = [],
  investorTransactions = [],
  loansData = { loans: [], repayments: [], summary: null },
  selectedInvestorId,
  setSelectedInvestorId,
  isTransactionModalOpen,
  setIsTransactionModalOpen,
  currency,
  handleAction,
  api,
  canManageInvestments,
  isReadOnly,
  selectedCompany,
  companies = [],
  refreshAll,
  SectionCard,
  DataTable
}) {
  const [mainTab, setMainTab] = useState("owner"); // owner | bank | kadam
  const [ownerView, setOwnerView] = useState("portfolio"); // portfolio | distribution | history
  const [activeTxInvestor, setActiveTxInvestor] = useState(null);
  const [txType, setTxType] = useState("Investment In");
  const [txMethod, setTxMethod] = useState("Cash");

  // Loan Create / Edit modal state
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState(null);
  const [loanForm, setLoanForm] = useState({
    companyId: "",
    fundingType: "Bank Loan",
    lenderName: "",
    principalAmount: "",
    interestRate: "",
    isInterestFree: false,
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    repaymentMode: "Monthly EMI",
    emiAmount: "",
    emiDay: "5",
    alertEnabled: true,
    alertDaysBefore: "",
    paymentAccount: "Bank",
    notes: ""
  });

  // Alert Setup Modal state
  const [alertSetupOpen, setAlertSetupOpen] = useState(false);
  const [alertSettingsForm, setAlertSettingsForm] = useState({
    enabled: true,
    defaultAlertDaysBefore: 5,
    enableEmiReminders: true,
    enableDueDateReminders: true,
    enableOverdueAlerts: true
  });

  // Repay modal state
  const [repayLoan, setRepayLoan] = useState(null);
  const [repayForm, setRepayForm] = useState({
    principalPaid: "",
    interestPaid: "0",
    paymentMethod: "Bank",
    paymentDate: new Date().toISOString().slice(0, 10),
    referenceNo: "",
    notes: ""
  });

  // Repayment history drawer
  const [historyLoan, setHistoryLoan] = useState(null);
  const [loanError, setLoanError] = useState("");
  const [loanSubmitting, setLoanSubmitting] = useState(false);

  const loans = useMemo(() => loansData?.loans || [], [loansData]);
  const repayments = useMemo(() => loansData?.repayments || [], [loansData]);
  const loanAlerts = useMemo(() => loansData?.alerts || [], [loansData]);
  const alertSettings = useMemo(
    () =>
      loansData?.alertSettings || {
        enabled: true,
        defaultAlertDaysBefore: 5,
        enableEmiReminders: true,
        enableDueDateReminders: true,
        enableOverdueAlerts: true
      },
    [loansData]
  );

  const summary = useMemo(() => {
    const s = loansData?.summary;
    if (s) return s;
    const totalOwnerInvestment = investments.reduce((sum, i) => sum + Number(i.investedFund || 0), 0);
    return {
      totalOwnerInvestment,
      totalLoansPrincipal: 0,
      totalPrincipalRepaid: 0,
      totalInterestPaid: 0,
      totalRepaid: 0,
      pendingLiability: 0,
      activeLoanCount: 0,
      overdueLoanCount: 0,
      closedLoanCount: 0,
      monthlyEmiCommitment: 0
    };
  }, [loansData, investments]);

  const bankLoans = useMemo(
    () => loans.filter((l) => l.fundingType === "Bank Loan" || l.fundingType === "Credit Line"),
    [loans]
  );

  const kadamLoans = useMemo(
    () => loans.filter((l) => l.fundingType === "Personal Hand Loan (Kadam)"),
    [loans]
  );

  const selectedInvestorHistory = investments.find((inv) => inv.id === selectedInvestorId);
  const filteredTransactions = investorTransactions.filter((t) => t.investorId === selectedInvestorId);

  const openTransactionModal = (investor, defaultType = "Investment In") => {
    setActiveTxInvestor(investor);
    setTxType(defaultType);
    setTxMethod("Cash");
    setIsTransactionModalOpen(true);
  };

  const closeTransactionModal = () => {
    setActiveTxInvestor(null);
    setIsTransactionModalOpen(false);
  };

  const handleRecordTransaction = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);
    const data = Object.fromEntries(formData);

    const result = await handleAction("POST", "/investments/transaction", {
      ...data,
      investorId: activeTxInvestor.id
    });

    if (result) {
      closeTransactionModal();
      refreshAll(true);
    }
  };

  const openAddLoanModal = (defaultFundingType) => {
    const defaultCompanyId =
      selectedCompany !== "all"
        ? String(selectedCompany)
        : String(companies[0]?.id || "");
    const isKadam = defaultFundingType === "Personal Hand Loan (Kadam)";
    setEditingLoan(null);
    setLoanError("");
    setLoanForm({
      companyId: defaultCompanyId,
      fundingType: defaultFundingType,
      lenderName: "",
      principalAmount: "",
      interestRate: isKadam ? "0" : "",
      isInterestFree: isKadam,
      startDate: new Date().toISOString().slice(0, 10),
      dueDate: "",
      repaymentMode: isKadam ? "Flexible" : "Monthly EMI",
      emiAmount: "",
      emiDay: "5",
      alertEnabled: true,
      alertDaysBefore: "",
      paymentAccount: isKadam ? "Cash" : "Bank",
      notes: ""
    });
    setLoanModalOpen(true);
  };

  const openEditLoanModal = (loan) => {
    setEditingLoan(loan);
    setLoanError("");
    setLoanForm({
      companyId: String(loan.companyId || ""),
      fundingType: loan.fundingType || "Bank Loan",
      lenderName: loan.lenderName || "",
      principalAmount: String(loan.principalAmount ?? ""),
      interestRate: String(loan.interestRate ?? "0"),
      isInterestFree: Boolean(loan.isInterestFree),
      startDate: (loan.startDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
      dueDate: (loan.dueDate || "").slice(0, 10),
      repaymentMode: loan.repaymentMode || "Flexible",
      emiAmount: String(loan.emiAmount ?? ""),
      emiDay: loan.emiDay ? String(loan.emiDay) : "",
      alertEnabled: loan.alertEnabled !== false,
      alertDaysBefore:
        loan.alertDaysBefore !== null && loan.alertDaysBefore !== undefined
          ? String(loan.alertDaysBefore)
          : "",
      paymentAccount: loan.paymentAccount || "Bank",
      notes: loan.notes || ""
    });
    setLoanModalOpen(true);
  };

  const openAlertSetupModal = () => {
    setLoanError("");
    setAlertSettingsForm({
      enabled: alertSettings.enabled !== false,
      defaultAlertDaysBefore: Number(alertSettings.defaultAlertDaysBefore ?? 5),
      enableEmiReminders: alertSettings.enableEmiReminders !== false,
      enableDueDateReminders: alertSettings.enableDueDateReminders !== false,
      enableOverdueAlerts: alertSettings.enableOverdueAlerts !== false
    });
    setAlertSetupOpen(true);
  };

  const submitAlertSettings = async (event) => {
    event.preventDefault();
    setLoanError("");
    setLoanSubmitting(true);
    try {
      await api("/loans/alert-settings", {
        method: "PUT",
        body: JSON.stringify({
          ...alertSettingsForm,
          defaultAlertDaysBefore: Number(alertSettingsForm.defaultAlertDaysBefore || 0)
        })
      });
      setAlertSetupOpen(false);
      await refreshAll(true);
    } catch (err) {
      setLoanError(err.message || "Could not update alert settings.");
    } finally {
      setLoanSubmitting(false);
    }
  };

  const submitLoanForm = async (event) => {
    event.preventDefault();
    setLoanError("");
    const companyId =
      selectedCompany !== "all" ? Number(selectedCompany) : Number(loanForm.companyId);
    if (!companyId || Number.isNaN(companyId)) {
      setLoanError("Please select a valid company.");
      return;
    }

    setLoanSubmitting(true);
    try {
      const payload = {
        ...loanForm,
        companyId,
        principalAmount: Number(loanForm.principalAmount || 0),
        interestRate: loanForm.isInterestFree ? 0 : Number(loanForm.interestRate || 0),
        emiAmount: loanForm.repaymentMode === "Monthly EMI" ? Number(loanForm.emiAmount || 0) : 0,
        emiDay: loanForm.repaymentMode === "Monthly EMI" && loanForm.emiDay ? Number(loanForm.emiDay) : null,
        alertEnabled: Boolean(loanForm.alertEnabled),
        alertDaysBefore: loanForm.alertDaysBefore !== "" ? Number(loanForm.alertDaysBefore) : null
      };

      if (editingLoan) {
        await api(`/loans/${editingLoan.id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await api("/loans", { method: "POST", body: JSON.stringify(payload) });
      }
      setLoanModalOpen(false);
      await refreshAll(true);
    } catch (err) {
      setLoanError(err.message || "Could not save loan.");
    } finally {
      setLoanSubmitting(false);
    }
  };

  const openRepayModal = (loan) => {
    setRepayLoan(loan);
    setLoanError("");
    const suggestedPrincipal =
      loan.repaymentMode === "Monthly EMI" && Number(loan.emiAmount || 0) > 0
        ? Math.min(Number(loan.emiAmount), Number(loan.principalRemaining || 0))
        : Number(loan.principalRemaining || 0);
    setRepayForm({
      principalPaid: String(suggestedPrincipal || ""),
      interestPaid: "0",
      paymentMethod: loan.paymentAccount || "Bank",
      paymentDate: new Date().toISOString().slice(0, 10),
      referenceNo: "",
      notes: ""
    });
  };

  const submitRepayForm = async (event) => {
    event.preventDefault();
    if (!repayLoan) return;
    setLoanError("");
    setLoanSubmitting(true);
    try {
      await api(`/loans/${repayLoan.id}/repay`, {
        method: "POST",
        body: JSON.stringify({
          ...repayForm,
          principalPaid: Number(repayForm.principalPaid || 0),
          interestPaid: Number(repayForm.interestPaid || 0)
        })
      });
      setRepayLoan(null);
      await refreshAll(true);
    } catch (err) {
      setLoanError(err.message || "Failed to record repayment.");
    } finally {
      setLoanSubmitting(false);
    }
  };

  const deleteLoan = async (loan) => {
    if (!window.confirm(`Move ${loan.fundingType} from "${loan.lenderName}" to Deleted Items?`)) {
      return;
    }
    try {
      await api(`/loans/${loan.id}`, { method: "DELETE" });
      await refreshAll(true);
    } catch (err) {
      window.alert(err.message || "Could not delete loan.");
    }
  };

  const renderLoanTable = (rows, emptyLabel, defaultFundingType, title, kicker) => (
    <SectionCard title={title} kicker={kicker}>
      <div className="capital-loans-toolbar">
        <p className="muted-copy">
          Loan principal increases Cash/Bank balance without inflating P&amp;L revenue. Only interest payments count as operating expense.
        </p>
        {canManageInvestments && !isReadOnly ? (
          <button
            type="button"
            className="save-row-btn"
            onClick={() => openAddLoanModal(defaultFundingType)}
          >
            + Add {defaultFundingType === "Personal Hand Loan (Kadam)" ? "Hand Loan / Kadam" : "Bank / Credit Loan"}
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <div className="task-empty">{emptyLabel}</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {selectedCompany === "all" ? <th>Company</th> : null}
                <th>Lender / Type</th>
                <th>Principal</th>
                <th>Interest &amp; Mode</th>
                <th>Dates</th>
                <th>Repaid</th>
                <th>Remaining</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((loan) => (
                <tr key={loan.id}>
                  {selectedCompany === "all" ? <td>{loan.companyName}</td> : null}
                  <td>
                    <strong>{loan.lenderName}</strong>
                    <div className="muted-copy" style={{ fontSize: "12px" }}>{loan.fundingType}</div>
                    {loan.notes ? <div className="muted-copy" style={{ fontSize: "11px" }}>{loan.notes}</div> : null}
                  </td>
                  <td>{currency(loan.principalAmount)}</td>
                  <td>
                    <div>{loan.isInterestFree ? "0% (No Interest)" : `${loan.interestRate}%`}</div>
                    <div className="muted-copy" style={{ fontSize: "12px" }}>
                      {loan.repaymentMode}
                      {loan.repaymentMode === "Monthly EMI" && loan.emiAmount > 0
                        ? ` • ${currency(loan.emiAmount)}/mo${loan.emiDay ? ` (Day ${loan.emiDay})` : ""}`
                        : ""}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: "12px" }}>Start: {loan.startDate || "—"}</div>
                    <div className="muted-copy" style={{ fontSize: "12px" }}>Due: {loan.dueDate || "Flexible"}</div>
                    <div style={{ marginTop: "4px" }}>
                      {loan.alertEnabled === false ? (
                        <span className="loan-alert-pill muted"><ErpIcon name="bellOff" /> Alerts muted</span>
                      ) : (
                        <span className="loan-alert-pill">
                          <ErpIcon name="bell" /> {loan.alertDaysBefore ?? alertSettings.defaultAlertDaysBefore}d reminder
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div>{currency(loan.totalRepaid)}</div>
                    <div className="muted-copy" style={{ fontSize: "11px" }}>
                      P: {currency(loan.principalRepaid)} | I: {currency(loan.interestPaid)}
                    </div>
                  </td>
                  <td>
                    <strong>{currency(loan.principalRemaining)}</strong>
                  </td>
                  <td>
                    <span className={statusBadgeClass(loan.status)}>{loan.status}</span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {canManageInvestments && !isReadOnly && loan.principalRemaining > 0 ? (
                        <button
                          type="button"
                          className="save-row-btn"
                          onClick={() => openRepayModal(loan)}
                        >
                          Pay / Repay
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => setHistoryLoan(loan)}
                      >
                        History
                      </button>
                      {canManageInvestments && !isReadOnly ? (
                        <>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => openEditLoanModal(loan)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="cancel-row-btn"
                            onClick={() => deleteLoan(loan)}
                          >
                            Delete
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );

  const operatingProfit = investments[0]?.operatingNetProfit;
  const emiReserve = investments[0]?.monthlyEmiCommitment ?? summary.monthlyEmiCommitment ?? 0;
  const distributableProfit = investments[0]?.distributableProfit ?? investments[0]?.netProfitForMonth ?? 0;

  return (
    <div className="section-stack">
      <header className="section-header-row">
        <div>
          <p className="kicker">Investments &amp; Liabilities</p>
          <h2 className="section-title">Capital &amp; Loans</h2>
        </div>
        <div className="tab-group">
          <button
            type="button"
            className={mainTab === "owner" ? "tab-btn active" : "tab-btn"}
            onClick={() => setMainTab("owner")}
          >
            Owner / Investor Capital
          </button>
          <button
            type="button"
            className={mainTab === "bank" ? "tab-btn active" : "tab-btn"}
            onClick={() => setMainTab("bank")}
          >
            Bank &amp; Financial Loans ({bankLoans.length})
          </button>
          <button
            type="button"
            className={mainTab === "kadam" ? "tab-btn active" : "tab-btn"}
            onClick={() => setMainTab("kadam")}
          >
            Hand Loans / Kadam ({kadamLoans.length})
          </button>
          {canManageInvestments && !isReadOnly ? (
            <button
              type="button"
              className="tab-btn"
              onClick={openAlertSetupModal}
              title="Configure EMI & Loan Due Date Alerts"
            >
              <ErpIcon name="bell" /> Alert Setup ({alertSettings.enabled ? `${alertSettings.defaultAlertDaysBefore}d` : "Off"})
            </button>
          ) : null}
        </div>
      </header>

      {/* 4 Top Summary Cards */}
      <section className="capital-loans-kpi-grid" aria-label="Capital and loans summary">
        <article className="accounting-summary-card positive">
          <span>Total Owner Investment</span>
          <strong>{currency(summary.totalOwnerInvestment)}</strong>
          <small>Returned / Dividend: {currency(summary.totalOwnerReturned || 0)}</small>
        </article>
        <article className="accounting-summary-card accent">
          <span>Total Active Loans / Kadam</span>
          <strong>{currency(summary.totalLoansPrincipal)}</strong>
          <small>{summary.activeLoanCount} active • {summary.overdueLoanCount} overdue</small>
        </article>
        <article className="accounting-summary-card balance">
          <span>Total Repaid</span>
          <strong>{currency(summary.totalRepaid)}</strong>
          <small>Principal: {currency(summary.totalPrincipalRepaid)} • Interest: {currency(summary.totalInterestPaid)}</small>
        </article>
        <article className="accounting-summary-card negative">
          <span>Pending Liability</span>
          <strong>{currency(summary.pendingLiability)}</strong>
          <small>Monthly EMI Reserve: {currency(summary.monthlyEmiCommitment)}</small>
        </article>
      </section>

      {/* Loan Payment Ending & Monthly EMI Alerts Strip */}
      {loanAlerts.length > 0 && (
        <section className="loan-alerts-panel" aria-label="Loan payment and EMI alerts">
          <div className="loan-alerts-head">
            <div>
              <strong><ErpIcon name="bell" /> Upcoming &amp; Overdue Loan / EMI Alerts ({loanAlerts.length})</strong>
              <span className="muted-copy" style={{ marginLeft: "10px", fontSize: "12px" }}>
                Reminding {alertSettings.defaultAlertDaysBefore} days ahead by default
              </span>
            </div>
            {canManageInvestments && !isReadOnly ? (
              <button type="button" className="btn-icon" onClick={openAlertSetupModal}>
                Configure Alerts
              </button>
            ) : null}
          </div>
          <div className="loan-alerts-list">
            {loanAlerts.map((alert) => {
              const targetLoan = loans.find((l) => Number(l.id) === Number(alert.loanId));
              return (
                <div key={alert.id} className={`loan-alert-card ${alert.severity}`}>
                  <div>
                    <div className="loan-alert-title">
                      <span>{alert.severity === "danger" ? <ErpIcon name="alertOctagon" /> : <ErpIcon name="clock" />}</span>
                      <strong>{alert.title}</strong>
                      {alert.companyName ? <span className="loan-alert-company">{alert.companyName}</span> : null}
                    </div>
                    <p>{alert.message}</p>
                  </div>
                  {canManageInvestments && !isReadOnly && targetLoan && targetLoan.principalRemaining > 0 ? (
                    <button
                      type="button"
                      className="save-row-btn"
                      onClick={() => openRepayModal(targetLoan)}
                    >
                      Pay / Repay
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {mainTab === "owner" && (
        <>
          <div className="tab-group" style={{ alignSelf: "flex-start" }}>
            <button
              type="button"
              className={ownerView === "portfolio" ? "tab-btn active" : "tab-btn"}
              onClick={() => setOwnerView("portfolio")}
            >
              Investment Portfolio
            </button>
            <button
              type="button"
              className={ownerView === "distribution" ? "tab-btn active" : "tab-btn"}
              onClick={() => setOwnerView("distribution")}
            >
              Profit Distribution
            </button>
            <button
              type="button"
              className={ownerView === "history" ? "tab-btn active" : "tab-btn"}
              onClick={() => setOwnerView("history")}
            >
              Investor History
            </button>
          </div>

          {ownerView === "portfolio" && (
            <SectionCard title="Investment Portfolio" kicker="Owner Capital &amp; Equity Tracking">
              <DataTable
                columns={[
                  { key: "investorName", label: "Investor" },
                  { key: "investedFund", label: "Invested", type: "number", render: (row) => currency(row.investedFund) },
                  { key: "returnedFund", label: "Returned", type: "number", render: (row) => currency(row.returnedFund) },
                  { key: "equityPct", label: "Equity (%)", type: "number", render: (row) => `${row.equityPct}%` },
                  { key: "monthlyProfitShare", label: "Protected Profit Share", editable: false, render: (row) => currency(row.monthlyProfitShare) },
                  { key: "cumulativeROI", label: "ROI", editable: false, render: (row) => `${row.cumulativeROI}%` },
                  {
                    key: "actions",
                    label: "Fund Actions",
                    editable: false,
                    render: (row) => (
                      <div style={{ display: "flex", gap: "8px" }}>
                        {canManageInvestments ? (
                          <button type="button" className="save-row-btn" onClick={() => openTransactionModal(row, "Investment In")}>Add Capital</button>
                        ) : null}
                        <button type="button" className="btn-icon" onClick={() => { setSelectedInvestorId(row.id); setOwnerView("history"); }}>History</button>
                      </div>
                    )
                  }
                ]}
                rows={investments}
                canEdit={canManageInvestments}
                canDelete={canManageInvestments}
                onEdit={(data) => handleAction("PUT", `/investments/${data.id}`, data)}
                onDelete={(id) => handleAction("DELETE", `/investments/${id}`)}
              />

              {canManageInvestments ? (
                <SectionCard title="Register New Investor" kicker="Onboarding">
                  <form className="form-grid" onSubmit={(e) => {
                    e.preventDefault();
                    const data = Object.fromEntries(new FormData(e.target));
                    if (selectedCompany !== "all") {
                      data.companyId = Number(selectedCompany);
                    } else {
                      data.companyId = Number(data.companyId);
                    }
                    if (!data.companyId || Number.isNaN(data.companyId)) {
                      window.alert("Please select a valid company before adding an investor.");
                      return;
                    }
                    handleAction("POST", "/investments", data);
                    e.target.reset();
                  }}>
                    <div className="form-group">
                      <label>Investor Name</label>
                      <input name="investorName" placeholder="Investor Name" required />
                    </div>

                    <div className="form-group">
                      <label>Contact Number</label>
                      <input name="contactNumber" placeholder="Contact Number" />
                    </div>

                    {selectedCompany === "all" ? (
                      <div className="form-group">
                        <label>Company</label>
                        <select name="companyId" required defaultValue="">
                          <option value="" disabled>Select company</option>
                          {(companies || []).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    <div className="form-group">
                      <label>Initial Investment Amount (₹)</label>
                      <input name="investedFund" type="number" step="0.01" placeholder="Initial Investment Amount" required defaultValue="0" />
                    </div>

                    <div className="form-group">
                      <label>Equity Share (%)</label>
                      <input name="equityPct" type="number" step="0.01" placeholder="Equity Share (%)" required defaultValue="0" />
                    </div>

                    <div className="form-group">
                      <label>Investment Date</label>
                      <input name="investedDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
                    </div>

                    <div className="form-group wide">
                      <label>Onboarding Notes</label>
                      <input name="notes" placeholder="Onboarding Notes" />
                    </div>

                    <button type="submit" style={{ height: "fit-content", alignSelf: "end" }}>Add Investor</button>
                  </form>
                </SectionCard>
              ) : (
                <p className="muted-copy">Investor access is view only. New investor entries and fund changes can only be handled by admin or manager accounts.</p>
              )}
            </SectionCard>
          )}

          {ownerView === "distribution" && (
            <SectionCard title="Profit Distribution" kicker="Loan EMI Reserve Protected Split">
              <div className="distribution-summary-card">
                <p className="kicker">Distributable Net Profit (After Loan EMI Reserve)</p>
                <h2>{currency(distributableProfit)}</h2>
                <p className="muted-copy">
                  {operatingProfit !== undefined
                    ? `Operating Profit: ${currency(operatingProfit)} − Active Monthly EMI Reserve: ${currency(emiReserve)} = Distributable: ${currency(distributableProfit)}`
                    : `Active Monthly EMI Reserve: ${currency(emiReserve)} is reserved before splitting profit share among partners.`}
                </p>
              </div>

              <DataTable
                columns={[
                  { key: "investorName", label: "Investor" },
                  { key: "equityPct", label: "Share %", render: (row) => `${row.equityPct}%` },
                  { key: "monthlyProfitShare", label: "Protected Profit Share", render: (row) => currency(row.monthlyProfitShare) },
                  {
                    key: "action",
                    label: "Action",
                    render: (row) => canManageInvestments ? <button type="button" className="save-row-btn" onClick={() => openTransactionModal(row, "Profit Payout Out")}>Pay Dividend</button> : <span className="muted-copy">View only</span>
                  }
                ]}
                rows={investments}
                canEdit={false}
              />
            </SectionCard>
          )}

          {ownerView === "history" && (
            <SectionCard title="Investor Transaction History" kicker={selectedInvestorHistory ? `History for ${selectedInvestorHistory.investorName}` : "Select an investor"}>
              {!selectedInvestorId ? (
                <div className="task-empty">Select an investor from the Portfolio tab to view detailed history.</div>
              ) : (
                <DataTable
                  columns={[
                    { key: "date", label: "Date" },
                    { key: "type", label: "Type" },
                    { key: "amount", label: "Amount", render: (row) => currency(row.amount) },
                    { key: "method", label: "Method" },
                    { key: "details", label: "Voucher/TXID", render: (row) => row.method === "UPI" ? row.transactionId : row.receiptNumber }
                  ]}
                  rows={filteredTransactions || []}
                  canEdit={false}
                />
              )}
            </SectionCard>
          )}
        </>
      )}

      {mainTab === "bank" &&
        renderLoanTable(
          bankLoans,
          "No bank loans or credit lines recorded yet.",
          "Bank Loan",
          "Bank & Financial Loans",
          "Institutional Borrowing & EMIs"
        )}

      {mainTab === "kadam" &&
        renderLoanTable(
          kadamLoans,
          "No personal hand loans (kadam) recorded yet.",
          "Personal Hand Loan (Kadam)",
          "Hand Loans / Kadam",
          "Personal & Temporary Borrowings"
        )}

      {/* Investor Add Capital / Dividend Modal */}
      {canManageInvestments && isTransactionModalOpen && activeTxInvestor && !isReadOnly && (
        <div className="modal-overlay">
          <div className="panel payment-method-box">
            <div className="modal-head">
              <h3>Record Transaction: {activeTxInvestor.investorName}</h3>
              <button type="button" className="btn-icon" onClick={closeTransactionModal}>✕</button>
            </div>
            <form onSubmit={handleRecordTransaction} className="form-grid" style={{ marginTop: "16px" }}>
              <div className="form-group wide">
                <label>Fund Direction</label>
                <select name="type" required value={txType} onChange={(e) => setTxType(e.target.value)}>
                  <option value="Investment In">Investment In (Add Capital)</option>
                  <option value="Profit Payout Out">Profit Payout (Dividend)</option>
                </select>
              </div>
              <div className="form-group">
                <label>Amount (₹)</label>
                <input name="amount" type="number" required placeholder="0" />
              </div>
              <div className="form-group">
                <label>Date</label>
                <input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
              </div>
              <div className="form-group">
                <label>Payment Method</label>
                <select name="method" required value={txMethod} onChange={(e) => setTxMethod(e.target.value)}>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                </select>
              </div>

              {txMethod === "UPI" && (
                <>
                  <div className="form-group">
                    <label>UPI ID</label>
                    <input name="upiId" placeholder="upi@handle" required />
                  </div>
                  <div className="form-group">
                    <label>Transaction ID</label>
                    <input name="transactionId" placeholder="UTR Number" required />
                  </div>
                </>
              )}

              {txMethod === "Cash" && (
                <div className="form-group wide">
                  <label>Receipt Number / Handover Note</label>
                  <input name="receiptNumber" placeholder="Receipt #" required />
                </div>
              )}

              <div className="modal-footer wide">
                <button type="button" className="cancel-row-btn" onClick={closeTransactionModal}>Cancel</button>
                <button type="submit" className="save-row-btn">Save Transaction &amp; Sync Ledger</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Loan Modal */}
      {canManageInvestments && loanModalOpen && !isReadOnly && (
        <div className="modal-overlay">
          <div className="panel payment-method-box capital-loan-modal">
            <div className="modal-head">
              <h3>{editingLoan ? `Edit ${editingLoan.fundingType}` : "Add Company Loan / Kadam"}</h3>
              <button type="button" className="btn-icon" onClick={() => setLoanModalOpen(false)}>✕</button>
            </div>
            {loanError ? <div className="error-banner" style={{ marginBottom: "12px" }}>{loanError}</div> : null}
            <form onSubmit={submitLoanForm} className="form-grid">
              {selectedCompany === "all" && !editingLoan ? (
                <div className="form-group">
                  <label>Company / Venture</label>
                  <select
                    value={loanForm.companyId}
                    onChange={(e) => setLoanForm((prev) => ({ ...prev, companyId: e.target.value }))}
                    required
                  >
                    <option value="" disabled>Select company</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="form-group">
                <label>Funding Type</label>
                <select
                  value={loanForm.fundingType}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, fundingType: e.target.value }))}
                  required
                >
                  {FUNDING_TYPES.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Lender Name (Bank / Person)</label>
                <input
                  value={loanForm.lenderName}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, lenderName: e.target.value }))}
                  placeholder="e.g. HDFC Bank / Partner Friend"
                  required
                />
              </div>

              <div className="form-group">
                <label>Principal Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={loanForm.principalAmount}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, principalAmount: e.target.value }))}
                  placeholder="100000"
                  required
                />
              </div>

              <div className="form-group">
                <label>Interest Rate (%)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={loanForm.isInterestFree}
                  value={loanForm.isInterestFree ? "0" : loanForm.interestRate}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, interestRate: e.target.value }))}
                  placeholder="0"
                />
                <label className="loan-checkbox-inline">
                  <input
                    type="checkbox"
                    checked={loanForm.isInterestFree}
                    onChange={(e) => setLoanForm((prev) => ({
                      ...prev,
                      isInterestFree: e.target.checked,
                      interestRate: e.target.checked ? "0" : prev.interestRate
                    }))}
                  />
                  <span>0% (No Interest)</span>
                </label>
              </div>

              <div className="form-group">
                <label>Disbursement Account</label>
                <select
                  value={loanForm.paymentAccount}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, paymentAccount: e.target.value }))}
                >
                  {PAYMENT_ACCOUNTS.map((acc) => (
                    <option key={acc} value={acc}>{acc}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Loan Start Date</label>
                <input
                  type="date"
                  value={loanForm.startDate}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, startDate: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label>Due Date (Optional)</label>
                <input
                  type="date"
                  value={loanForm.dueDate}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, dueDate: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label>Repayment Mode</label>
                <select
                  value={loanForm.repaymentMode}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, repaymentMode: e.target.value }))}
                >
                  {REPAYMENT_MODES.map((mode) => (
                    <option key={mode} value={mode}>{mode}</option>
                  ))}
                </select>
              </div>

              {loanForm.repaymentMode === "Monthly EMI" && (
                <>
                  <div className="form-group">
                    <label>Monthly EMI Amount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={loanForm.emiAmount}
                      onChange={(e) => setLoanForm((prev) => ({ ...prev, emiAmount: e.target.value }))}
                      placeholder="Monthly installment"
                    />
                  </div>
                  <div className="form-group">
                    <label>Monthly EMI Day (1–31)</label>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={loanForm.emiDay}
                      onChange={(e) => setLoanForm((prev) => ({ ...prev, emiDay: e.target.value }))}
                      placeholder="5"
                    />
                  </div>
                </>
              )}

              <div className="form-group">
                <label>Notification &amp; Alert Setup</label>
                <label className="loan-checkbox-inline">
                  <input
                    type="checkbox"
                    checked={loanForm.alertEnabled}
                    onChange={(e) => setLoanForm((prev) => ({ ...prev, alertEnabled: e.target.checked }))}
                  />
                  <span>Enable EMI / Payment Ending Alerts</span>
                </label>
              </div>

              {loanForm.alertEnabled ? (
                <div className="form-group">
                  <label>Alert Lead Days (Optional)</label>
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={loanForm.alertDaysBefore}
                    onChange={(e) => setLoanForm((prev) => ({ ...prev, alertDaysBefore: e.target.value }))}
                    placeholder={`Default (${alertSettings.defaultAlertDaysBefore} days before)`}
                  />
                </div>
              ) : null}

              <div className="form-group wide">
                <label>Notes / Purpose</label>
                <input
                  value={loanForm.notes}
                  onChange={(e) => setLoanForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Purpose of loan / repayment agreement"
                />
              </div>

              <div className="modal-footer wide">
                <button type="button" className="cancel-row-btn" onClick={() => setLoanModalOpen(false)}>Cancel</button>
                <button type="submit" className="save-row-btn" disabled={loanSubmitting}>
                  {loanSubmitting ? "Saving..." : editingLoan ? "Update Loan" : "Save Loan & Update Cash Flow"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pay / Repay Loan Modal */}
      {canManageInvestments && repayLoan && !isReadOnly && (
        <div className="modal-overlay">
          <div className="panel payment-method-box capital-loan-modal">
            <div className="modal-head">
              <h3>Record Repayment: {repayLoan.lenderName}</h3>
              <button type="button" className="btn-icon" onClick={() => setRepayLoan(null)}>✕</button>
            </div>
            <div className="loan-repay-banner">
              <span>Remaining Principal: <strong>{currency(repayLoan.principalRemaining)}</strong></span>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setRepayForm((prev) => ({ ...prev, principalPaid: String(repayLoan.principalRemaining) }))}
              >
                Fill Full Balance
              </button>
            </div>
            {loanError ? <div className="error-banner" style={{ marginBottom: "12px" }}>{loanError}</div> : null}
            <form onSubmit={submitRepayForm} className="form-grid">
              <div className="form-group">
                <label>Principal Paid (₹)</label>
                <input
                  type="number"
                  min="0"
                  max={repayLoan.principalRemaining}
                  step="0.01"
                  value={repayForm.principalPaid}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, principalPaid: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label>Interest Paid (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={repayForm.interestPaid}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, interestPaid: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label>Paid From Account</label>
                <select
                  value={repayForm.paymentMethod}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, paymentMethod: e.target.value }))}
                >
                  {PAYMENT_ACCOUNTS.map((acc) => (
                    <option key={acc} value={acc}>{acc}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Payment Date</label>
                <input
                  type="date"
                  value={repayForm.paymentDate}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, paymentDate: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group wide">
                <label>UTR / Receipt Reference</label>
                <input
                  value={repayForm.referenceNo}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, referenceNo: e.target.value }))}
                  placeholder="Optional UTR / voucher number"
                />
              </div>

              <div className="form-group wide">
                <label>Notes</label>
                <input
                  value={repayForm.notes}
                  onChange={(e) => setRepayForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="EMI installment note or settlement remarks"
                />
              </div>

              <div className="modal-footer wide">
                <button type="button" className="cancel-row-btn" onClick={() => setRepayLoan(null)}>Cancel</button>
                <button type="submit" className="save-row-btn" disabled={loanSubmitting}>
                  {loanSubmitting ? "Recording..." : "Save Repayment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global Loan & EMI Alert Setup Modal */}
      {canManageInvestments && alertSetupOpen && !isReadOnly && (
        <div className="modal-overlay">
          <div className="panel payment-method-box capital-loan-modal">
            <div className="modal-head">
              <h3><ErpIcon name="bell" /> Loan Payment &amp; EMI Alert Setup</h3>
              <button type="button" className="btn-icon" onClick={() => setAlertSetupOpen(false)}>✕</button>
            </div>
            {loanError ? <div className="error-banner" style={{ marginBottom: "12px" }}>{loanError}</div> : null}
            <form onSubmit={submitAlertSettings} className="form-grid">
              <div className="form-group wide">
                <label className="loan-checkbox-inline">
                  <input
                    type="checkbox"
                    checked={alertSettingsForm.enabled}
                    onChange={(e) => setAlertSettingsForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                  />
                  <span><strong>Enable Loan Payment &amp; EMI Notifications</strong></span>
                </label>
              </div>

              <div className="form-group wide">
                <label>Default Reminder Window (Days Before EMI or Ending Date)</label>
                <input
                  type="number"
                  min="0"
                  max="90"
                  value={alertSettingsForm.defaultAlertDaysBefore}
                  onChange={(e) => setAlertSettingsForm((prev) => ({ ...prev, defaultAlertDaysBefore: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group wide">
                <label>Active Alert Types</label>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
                  <label className="loan-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={alertSettingsForm.enableEmiReminders}
                      onChange={(e) => setAlertSettingsForm((prev) => ({ ...prev, enableEmiReminders: e.target.checked }))}
                    />
                    <span>Monthly EMI Date Reminders (skipped automatically once that month&apos;s repayment is paid)</span>
                  </label>
                  <label className="loan-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={alertSettingsForm.enableDueDateReminders}
                      onChange={(e) => setAlertSettingsForm((prev) => ({ ...prev, enableDueDateReminders: e.target.checked }))}
                    />
                    <span>Loan Payment Ending / Final Due Date Reminders</span>
                  </label>
                  <label className="loan-checkbox-inline">
                    <input
                      type="checkbox"
                      checked={alertSettingsForm.enableOverdueAlerts}
                      onChange={(e) => setAlertSettingsForm((prev) => ({ ...prev, enableOverdueAlerts: e.target.checked }))}
                    />
                    <span>Urgent Overdue Payment &amp; Overdue EMI Alerts</span>
                  </label>
                </div>
              </div>

              <div className="modal-footer wide">
                <button type="button" className="cancel-row-btn" onClick={() => setAlertSetupOpen(false)}>Cancel</button>
                <button type="submit" className="save-row-btn" disabled={loanSubmitting}>
                  {loanSubmitting ? "Saving..." : "Save Alert Setup"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Loan Repayment History Modal */}
      {historyLoan && (
        <div className="modal-overlay">
          <div className="panel payment-method-box capital-loan-modal">
            <div className="modal-head">
              <h3>Repayment History: {historyLoan.lenderName}</h3>
              <button type="button" className="btn-icon" onClick={() => setHistoryLoan(null)}>✕</button>
            </div>
            <p className="muted-copy" style={{ marginBottom: "12px" }}>
              Principal: {currency(historyLoan.principalAmount)} • Repaid: {currency(historyLoan.totalRepaid)} • Remaining: {currency(historyLoan.principalRemaining)}
            </p>
            <DataTable
              columns={[
                { key: "paymentDate", label: "Date" },
                { key: "principalPaid", label: "Principal", render: (row) => currency(row.principalPaid) },
                { key: "interestPaid", label: "Interest", render: (row) => currency(row.interestPaid) },
                { key: "totalPaid", label: "Total", render: (row) => currency(row.totalPaid) },
                { key: "paymentMethod", label: "Account" },
                { key: "referenceNo", label: "Ref", render: (row) => row.referenceNo || "—" }
              ]}
              rows={repayments.filter((r) => Number(r.loanId) === Number(historyLoan.id))}
              canEdit={false}
            />
            <div className="modal-footer">
              <button type="button" className="cancel-row-btn" onClick={() => setHistoryLoan(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
