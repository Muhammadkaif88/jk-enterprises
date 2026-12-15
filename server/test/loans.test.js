import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let techToken;
let investorToken;
let managerCo2Token;
let bankLoanId;
let kadamLoanId;
let investorId;

before(async () => {
  const adminLogin = await api.post("/auth/login", {
    email: "owner@jkcompy.local",
    password: "Admin-Test-Pass-1"
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  // Ordinary technician
  await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Loan Test Tech",
      email: "loan.tech@jkcompy.local",
      role: "technician",
      password: "Tech-Loan-Pass-1"
    },
    { token: adminToken }
  );
  techToken = (
    await api.post("/auth/login", {
      email: "loan.tech@jkcompy.local",
      password: "Tech-Loan-Pass-1"
    })
  ).body.token;

  // Read-only investor
  await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Loan Test Investor",
      email: "loan.investor@jkcompy.local",
      role: "investor",
      password: "Inv-Loan-Pass-1"
    },
    { token: adminToken }
  );
  investorToken = (
    await api.post("/auth/login", {
      email: "loan.investor@jkcompy.local",
      password: "Inv-Loan-Pass-1"
    })
  ).body.token;

  // Manager scoped strictly to Company 2
  await api.post(
    "/team",
    {
      companyId: 2,
      fullName: "Loan Test Manager Co2",
      email: "loan.mgr2@jkcompy.local",
      role: "manager",
      password: "Mgr-Loan-Pass-1"
    },
    { token: adminToken }
  );
  managerCo2Token = (
    await api.post("/auth/login", {
      email: "loan.mgr2@jkcompy.local",
      password: "Mgr-Loan-Pass-1"
    })
  ).body.token;
});

after(() => server.close());

describe("Capital & Loans / Investments & Liabilities", () => {
  it("enforces RBAC: technician cannot view or mutate loans, investor is view-only", async () => {
    const techRead = await api.get("/loans", { token: techToken });
    assert.equal(techRead.status, 403);

    const techCreate = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Bank Loan",
        lenderName: "Blocked Bank",
        principalAmount: 10000
      },
      { token: techToken }
    );
    assert.equal(techCreate.status, 403);

    const invRead = await api.get("/loans", { token: investorToken });
    assert.equal(invRead.status, 200);

    const invCreate = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Bank Loan",
        lenderName: "Blocked Bank",
        principalAmount: 10000
      },
      { token: investorToken }
    );
    assert.equal(invCreate.status, 403);
  });

  it("creates Bank Loan and 0% Hand Loan (Kadam) without inflating P&L revenue", async () => {
    const today = new Date().toISOString().slice(0, 10);

    // Real income and expense in current month on Company 1
    await api.post(
      "/finance",
      {
        companyId: 1,
        transactionType: "income",
        amount: 25000,
        category: "Kit Sales",
        description: "Kit batch sale",
        entryDate: today
      },
      { token: adminToken }
    );
    await api.post(
      "/finance",
      {
        companyId: 1,
        transactionType: "expense",
        amount: 5000,
        category: "Operations",
        description: "Shipping",
        entryDate: today
      },
      { token: adminToken }
    );

    const bankRes = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Bank Loan",
        lenderName: "HDFC Business",
        principalAmount: 100000,
        interestRate: 11.5,
        isInterestFree: false,
        startDate: today,
        dueDate: "2099-12-31",
        repaymentMode: "Monthly EMI",
        emiAmount: 5000,
        emiDay: 5,
        paymentAccount: "Bank",
        notes: "Working capital loan"
      },
      { token: adminToken }
    );
    assert.equal(bankRes.status, 201);
    bankLoanId = bankRes.body.loan.id;
    assert.equal(bankRes.body.loan.status, "Active");
    assert.equal(bankRes.body.loan.principalRemaining, 100000);
    assert.equal(bankRes.body.financeEntry.transactionType, "liability_in");

    const kadamRes = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Personal Hand Loan (Kadam)",
        lenderName: "Rafeek K",
        principalAmount: 40000,
        interestRate: 12, // should be zeroed when isInterestFree is true
        isInterestFree: true,
        startDate: "2020-01-01",
        dueDate: "2020-02-01", // past due date -> Overdue
        repaymentMode: "Flexible",
        paymentAccount: "Cash",
        notes: "Urgent stock purchase kadam"
      },
      { token: adminToken }
    );
    assert.equal(kadamRes.status, 201);
    kadamLoanId = kadamRes.body.loan.id;
    assert.equal(kadamRes.body.loan.interestRate, 0);
    assert.equal(kadamRes.body.loan.isInterestFree, true);
    assert.equal(kadamRes.body.loan.status, "Overdue");

    const summaryRes = await api.get("/finance/summary?companyId=1", { token: adminToken });
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.body.month.income, 25000);
    assert.equal(summaryRes.body.month.expense, 5000);
    assert.equal(summaryRes.body.month.profit, 20000);
    assert.equal(summaryRes.body.cashFlow.liabilityIn, 140000);
    assert.equal(summaryRes.body.cashFlow.cashBalance, 160000);

    const loansList = await api.get("/loans?companyId=1", { token: adminToken });
    assert.equal(loansList.status, 200);
    assert.equal(loansList.body.summary.totalLoansPrincipal, 140000);
    assert.equal(loansList.body.summary.pendingLiability, 140000);
    assert.equal(loansList.body.summary.activeLoanCount, 2);
    assert.equal(loansList.body.summary.overdueLoanCount, 1);
    assert.equal(loansList.body.summary.monthlyEmiCommitment, 5000);
  });

  it("protects investor profit share by reserving active monthly EMI obligations", async () => {
    const invCreate = await api.post(
      "/investments",
      {
        companyId: 1,
        investorName: "Partner A",
        investedFund: 0, // avoid altering cashBalance via POST /investments income sync
        equityPct: 50
      },
      { token: adminToken }
    );
    assert.equal(invCreate.status, 201);
    investorId = invCreate.body.id;

    const portfolio = await api.get("/investments?companyId=1", { token: adminToken });
    assert.equal(portfolio.status, 200);
    const partnerA = portfolio.body.find((i) => i.id === investorId);
    assert.ok(partnerA);
    assert.equal(partnerA.operatingNetProfit, 20000);
    assert.equal(partnerA.monthlyEmiCommitment, 5000);
    assert.equal(partnerA.distributableProfit, 15000);
    assert.equal(partnerA.monthlyProfitShare, 7500);
  });

  it("records partial & full repayments, counts only interest as P&L expense, and closes loan", async () => {
    const today = new Date().toISOString().slice(0, 10);

    // Partial repayment: 20,000 principal + 1,500 interest
    const partialRes = await api.post(
      `/loans/${bankLoanId}/repay`,
      {
        principalPaid: 20000,
        interestPaid: 1500,
        paymentMethod: "Bank",
        paymentDate: today,
        referenceNo: "UTR-001",
        notes: "EMI 1"
      },
      { token: adminToken }
    );
    assert.equal(partialRes.status, 201);
    assert.equal(partialRes.body.loan.status, "Partially Paid");
    assert.equal(partialRes.body.loan.principalRemaining, 80000);
    assert.equal(partialRes.body.loan.totalRepaid, 21500);
    assert.equal(partialRes.body.financePrincipalEntry.transactionType, "liability_out");
    assert.equal(partialRes.body.financeInterestEntry.transactionType, "expense");

    const summaryAfterPartial = await api.get("/finance/summary?companyId=1", { token: adminToken });
    assert.equal(summaryAfterPartial.body.month.income, 25000);
    // Only interest (1,500) added to operating expense (5,000 + 1,500 = 6,500)
    assert.equal(summaryAfterPartial.body.month.expense, 6500);
    assert.equal(summaryAfterPartial.body.month.profit, 18500);
    assert.equal(summaryAfterPartial.body.cashFlow.liabilityOut, 20000);
    assert.equal(summaryAfterPartial.body.cashFlow.cashBalance, 138500);

    // Reject principal overpayment
    const overpayRes = await api.post(
      `/loans/${kadamLoanId}/repay`,
      { principalPaid: 50000, interestPaid: 0 },
      { token: adminToken }
    );
    assert.equal(overpayRes.status, 400);

    // Investor cannot approve repayment
    const invRepay = await api.post(
      `/loans/${bankLoanId}/repay`,
      { principalPaid: 1000, interestPaid: 0 },
      { token: investorToken }
    );
    assert.equal(invRepay.status, 403);

    // Close Bank Loan by paying remaining 80,000 principal
    const closeRes = await api.post(
      `/loans/${bankLoanId}/repay`,
      {
        principalPaid: 80000,
        interestPaid: 0,
        paymentMethod: "Bank",
        paymentDate: today,
        notes: "Final settlement"
      },
      { token: adminToken }
    );
    assert.equal(closeRes.status, 201);
    assert.equal(closeRes.body.loan.status, "Closed");
    assert.equal(closeRes.body.loan.principalRemaining, 0);

    const repayHistory = await api.get(`/loans/${bankLoanId}/repayments`, { token: adminToken });
    assert.equal(repayHistory.status, 200);
    assert.equal(repayHistory.body.length, 2);

    // With Bank Loan closed, monthlyEmiCommitment is 0 -> full operating profit (18,500) is distributable
    const portfolioAfterClose = await api.get("/investments?companyId=1", { token: adminToken });
    const partnerA = portfolioAfterClose.body.find((i) => i.id === investorId);
    assert.equal(partnerA.monthlyEmiCommitment, 0);
    assert.equal(partnerA.distributableProfit, 18500);
    assert.equal(partnerA.monthlyProfitShare, 9250);
  });

  it("enforces cross-company isolation and supports soft delete + recycle bin restore", async () => {
    const crossCreate = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Bank Loan",
        lenderName: "Cross Company Attempt",
        principalAmount: 10000
      },
      { token: managerCo2Token }
    );
    assert.equal(crossCreate.status, 403);

    const co2List = await api.get("/loans", { token: managerCo2Token });
    assert.equal(co2List.status, 200);
    assert.equal(co2List.body.loans.length, 0);

    const crossRepay = await api.post(
      `/loans/${kadamLoanId}/repay`,
      { principalPaid: 1000, interestPaid: 0 },
      { token: managerCo2Token }
    );
    assert.equal(crossRepay.status, 404);

    // Soft-delete kadam loan & verify Recycle Bin restore
    const delRes = await api.del(`/loans/${kadamLoanId}`, { token: adminToken });
    assert.equal(delRes.status, 204);

    const binRes = await api.get("/recycle-bin", { token: adminToken });
    assert.equal(binRes.status, 200);
    const binLoan = binRes.body.find((item) => item.collection === "loans" && item.id === kadamLoanId);
    assert.ok(binLoan);

    const restoreRes = await api.post(`/recycle-bin/loans/${kadamLoanId}/restore`, {}, { token: adminToken });
    assert.equal(restoreRes.status, 200);

    const afterRestore = await api.get("/loans?companyId=1", { token: adminToken });
    assert.ok(afterRestore.body.loans.some((l) => l.id === kadamLoanId));
  });

  it("generates EMI & payment-ending alerts, respects alert-settings, and clears EMI alert once paid", async () => {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const todayDay = now.getUTCDate();

    const soonDate = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const laterDate = new Date(now.getTime() + 9 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // Loan 1: EMI due today + ending in 9 days
    const emiLoanRes = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Bank Loan",
        lenderName: "SBI EMI Alert Test",
        principalAmount: 30000,
        interestRate: 9,
        startDate: todayIso,
        dueDate: laterDate,
        repaymentMode: "Monthly EMI",
        emiAmount: 3000,
        emiDay: todayDay,
        alertEnabled: true
      },
      { token: adminToken }
    );
    assert.equal(emiLoanRes.status, 201);
    const emiLoanId = emiLoanRes.body.loan.id;

    // Loan 2: Hand Loan ending in 3 days
    const endingSoonRes = await api.post(
      "/loans",
      {
        companyId: 1,
        fundingType: "Personal Hand Loan (Kadam)",
        lenderName: "Kadam Due Soon",
        principalAmount: 10000,
        isInterestFree: true,
        startDate: todayIso,
        dueDate: soonDate,
        repaymentMode: "Lump Sum",
        alertEnabled: true
      },
      { token: adminToken }
    );
    assert.equal(endingSoonRes.status, 201);
    const endingSoonId = endingSoonRes.body.loan.id;

    // Default alert window is 5 days -> SBI EMI due today + Kadam due in 3 days should alert; 9-day ending should NOT yet alert
    const alertsRes1 = await api.get("/loans/alerts?companyId=1", { token: adminToken });
    assert.equal(alertsRes1.status, 200);
    assert.ok(alertsRes1.body.alerts.some((a) => a.loanId === emiLoanId && a.alertType === "emi_due_today"));
    assert.ok(alertsRes1.body.alerts.some((a) => a.loanId === endingSoonId && a.alertType === "loan_due_upcoming"));
    assert.ok(!alertsRes1.body.alerts.some((a) => a.loanId === emiLoanId && a.alertType === "loan_due_upcoming"));

    // Investor cannot change alert settings; Admin/Manager can expand window to 12 days
    const invSettingsRes = await api.put(
      "/loans/alert-settings",
      { defaultAlertDaysBefore: 12 },
      { token: investorToken }
    );
    assert.equal(invSettingsRes.status, 403);

    const updateSettingsRes = await api.put(
      "/loans/alert-settings",
      {
        enabled: true,
        defaultAlertDaysBefore: 12,
        enableEmiReminders: true,
        enableDueDateReminders: true,
        enableOverdueAlerts: true
      },
      { token: adminToken }
    );
    assert.equal(updateSettingsRes.status, 200);
    assert.equal(updateSettingsRes.body.alertSettings.defaultAlertDaysBefore, 12);
    assert.ok(updateSettingsRes.body.alerts.some((a) => a.loanId === emiLoanId && a.alertType === "loan_due_upcoming"));

    // Recording this month's EMI repayment clears the current month's EMI due alert automatically
    const payEmiRes = await api.post(
      `/loans/${emiLoanId}/repay`,
      { principalPaid: 3000, interestPaid: 0, paymentMethod: "Bank", paymentDate: todayIso },
      { token: adminToken }
    );
    assert.equal(payEmiRes.status, 201);

    const alertsAfterEmiPay = await api.get("/loans/alerts?companyId=1", { token: adminToken });
    assert.ok(!alertsAfterEmiPay.body.alerts.some((a) => a.loanId === emiLoanId && a.alertType === "emi_due_today"));

    // Muting alerts per loan hides remaining alerts for that loan
    const muteRes = await api.put(
      `/loans/${endingSoonId}`,
      { alertEnabled: false },
      { token: adminToken }
    );
    assert.equal(muteRes.status, 200);
    const alertsAfterMute = await api.get("/loans/alerts?companyId=1", { token: adminToken });
    assert.ok(!alertsAfterMute.body.alerts.some((a) => a.loanId === endingSoonId));
  });
});
