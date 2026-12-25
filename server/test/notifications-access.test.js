import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";
import { computeTaskAlerts, computeFinancialAndPaymentAlerts } from "../../client/src/notificationHelpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let managerAcc;
let accountantAcc;
let staffAcc;
let otherStaffAcc;

async function createAndLogin({ fullName, email, role, staffCategory, canAssignTasks = false }) {
  const created = await api.post(
    "/team",
    {
      companyId: 1,
      fullName,
      email,
      phone: "9999999999",
      password: "Password123!",
      role,
      staffCategory,
      canAssignTasks,
      dailyWage: 500
    },
    { token: adminToken }
  );
  assert.equal(created.status, 201);
  const login = await api.post("/auth/login", { email, password: "Password123!" });
  assert.equal(login.status, 200);
  return { staff: created.body, token: login.body.token, user: login.body.user, rbac: login.body.rbac };
}

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;
  managerAcc = await createAndLogin({ fullName: "Manager User", email: "notif.mgr@example.com", role: "manager", staffCategory: "Manager" });
  accountantAcc = await createAndLogin({ fullName: "Accountant User", email: "notif.acc@example.com", role: "technician", staffCategory: "Accountant" });
  staffAcc = await createAndLogin({ fullName: "Field Tech", email: "notif.staff@example.com", role: "technician", staffCategory: "Trainer" });
  otherStaffAcc = await createAndLogin({ fullName: "Other Tech", email: "notif.other@example.com", role: "technician", staffCategory: "Trainer" });
});

after(() => server.close());

describe("Task Lifecycle Notifications & Financial/Loan Alert Role Access", () => {
  it("tracks assignedAt, submittedAt, completedAt, approvedAt and produces accurate alerts for staff and manager", async () => {
    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

    // 1. Manager assigns a task to Field Tech
    const assigned = await api.post(
      "/tasks",
      {
        companyId: 1,
        title: "Calibrate CNC Router",
        assigneeId: staffAcc.staff.id,
        dueDate: futureDate,
        priority: "High",
        checklist: ["Check spindle", "Verify Z-axis"]
      },
      { token: managerAcc.token }
    );
    assert.equal(assigned.status, 201);
    assert.ok(assigned.body.assignedAt, "assignedAt should be populated");
    assert.equal(assigned.body.assignedBy, "Manager User");

    const staffAlertsAssigned = computeTaskAlerts([assigned.body], staffAcc.staff, false);
    assert.equal(staffAlertsAssigned.length, 1);
    assert.match(staffAlertsAssigned[0].id, /^TASK-NEW-/);

    const otherAlertsAssigned = computeTaskAlerts([assigned.body], otherStaffAcc.staff, false);
    assert.equal(otherAlertsAssigned.length, 0, "unassigned staff should not receive task alert");

    // 2. Staff ticks all checklist steps and submits for review
    const checked = await api.put(
      `/tasks/${assigned.body.id}`,
      {
        checklist: assigned.body.checklist.map((c) => ({ ...c, done: true })),
        status: "review"
      },
      { token: staffAcc.token }
    );
    assert.equal(checked.status, 200);
    assert.equal(checked.body.status, "review");
    assert.ok(checked.body.submittedAt, "submittedAt should be stamped on review submission");
    assert.equal(checked.body.submittedBy, "Field Tech");

    const mgrReviewAlerts = computeTaskAlerts([checked.body], managerAcc.staff, true);
    assert.equal(mgrReviewAlerts.length, 1);
    assert.match(mgrReviewAlerts[0].id, /^TASK-REVIEW-/);

    // 3. Manager approves / marks task completed ("done")
    const approved = await api.put(
      `/tasks/${assigned.body.id}`,
      { status: "done" },
      { token: managerAcc.token }
    );
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, "done");
    assert.ok(approved.body.completedAt, "completedAt should be recorded");
    assert.ok(approved.body.approvedAt, "approvedAt should be recorded");
    assert.equal(approved.body.approvedBy, "Manager User");

    const staffApprovedAlerts = computeTaskAlerts([approved.body], staffAcc.staff, false);
    assert.equal(staffApprovedAlerts.length, 1);
    assert.match(staffApprovedAlerts[0].id, /^TASK-DONE-MY-/);
    assert.match(staffApprovedAlerts[0].title, /Approved \/ Completed/);

    const mgrCompletedAlerts = computeTaskAlerts([approved.body], managerAcc.staff, true);
    assert.equal(mgrCompletedAlerts.length, 1);
    assert.match(mgrCompletedAlerts[0].id, /^TASK-DONE-MGR-/);
  });

  it("delivers company loan, EMI, pending payment alerts to Admin, Manager, and Accountant only — blocked from regular staff", async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const tomorrowDay = new Date(Date.now() + 86400000).getDate();

    // Admin creates a company loan with upcoming EMI & due date tomorrow
    const loanRes = await api.post(
      "/loans",
      {
        companyId: 1,
        lenderName: "Federal Bank Term Loan",
        principalAmount: 150000,
        fundingType: "Bank Loan",
        repaymentMode: "Monthly EMI",
        emiAmount: 12500,
        emiDay: tomorrowDay,
        dueDate: tomorrow,
        alertEnabled: true,
        alertDaysBefore: 7
      },
      { token: adminToken }
    );
    assert.equal(loanRes.status, 201);

    // Accountant and Manager should have investment:view RBAC enabled by default
    assert.ok(accountantAcc.rbac?.permissions?.investment?.view, "Accountant should have investment:view permission");
    assert.ok(managerAcc.rbac?.permissions?.investment?.view, "Manager should have investment:view permission");
    assert.equal(Boolean(staffAcc.rbac?.permissions?.investment?.view), false, "Ordinary staff must NOT have investment:view");

    // Admin, Manager, Accountant all receive loan alerts (HTTP 200 + non-empty alerts)
    for (const [label, tok] of [
      ["Admin", adminToken],
      ["Manager", managerAcc.token],
      ["Accountant", accountantAcc.token]
    ]) {
      const alertRes = await api.get("/loans/alerts?companyId=1", { token: tok });
      assert.equal(alertRes.status, 200, `${label} must be able to read /loans/alerts`);
      assert.ok(Array.isArray(alertRes.body.alerts) && alertRes.body.alerts.length >= 1, `${label} should receive urgent loan/EMI alert`);

      const billRes = await api.get("/billing?companyId=1", { token: tok });
      assert.equal(billRes.status, 200, `${label} must be able to read /billing`);

      const printAlertRes = await api.get("/print-orders/alerts?companyId=1", { token: tok });
      assert.equal(printAlertRes.status, 200, `${label} must be able to read /print-orders/alerts`);

      const bellFinancial = computeFinancialAndPaymentAlerts({
        canViewFinancialAlerts: true,
        loanAlerts: alertRes.body.alerts,
        billing: [{ id: 99, invoiceNumber: "INV-001", customerName: "Test Co", status: "Pending" }],
        salaries: [{ id: 55, staffName: "Field Tech", month: 12, year: 2026, finalAmount: 15000, status: "approved" }],
        printAlerts: [{ orderId: 10, type: "balance", message: "₹500 pending" }]
      });
      assert.ok(bellFinancial.some((a) => a.category === "loan"), `${label} bell alerts must include loan/EMI alerts`);
      assert.ok(bellFinancial.some((a) => a.id === "NOTIF-SAL-55"), `${label} bell alerts must include pending salary payout alerts`);
      assert.ok(bellFinancial.some((a) => a.id === "NOTIF-INV-99"), `${label} bell alerts must include pending invoice alerts`);
      assert.ok(bellFinancial.some((a) => a.id === "NOTIF-3D-10"), `${label} bell alerts must include 3D order payment alerts`);
    }

    // Ordinary staff (technician / trainer) must get HTTP 403 on all loan, investment, finance & billing APIs
    const staffLoanRes = await api.get("/loans/alerts?companyId=1", { token: staffAcc.token });
    assert.equal(staffLoanRes.status, 403, "Ordinary staff must be blocked from /loans/alerts");

    const staffLoansListRes = await api.get("/loans?companyId=1", { token: staffAcc.token });
    assert.equal(staffLoansListRes.status, 403, "Ordinary staff must be blocked from /loans");

    const staffInvestRes = await api.get("/investments?companyId=1", { token: staffAcc.token });
    assert.equal(staffInvestRes.status, 403, "Ordinary staff must be blocked from /investments");

    const staffFinanceRes = await api.get("/finance?companyId=1", { token: staffAcc.token });
    assert.equal(staffFinanceRes.status, 403, "Ordinary staff must be blocked from /finance");

    const staffBillingRes = await api.get("/billing?companyId=1", { token: staffAcc.token });
    assert.equal(staffBillingRes.status, 403, "Ordinary staff must be blocked from /billing");

    // And computeFinancialAndPaymentAlerts must return [] for staff even if salaries rows exist in state
    const staffBellFinancial = computeFinancialAndPaymentAlerts({
      canViewFinancialAlerts: false,
      loanAlerts: [{ id: "LOAN-1", title: "EMI Due", message: "Secret loan" }],
      billing: [{ id: 99, invoiceNumber: "INV-001", customerName: "Test Co", status: "Pending" }],
      salaries: [{ id: 55, staffName: "Field Tech", month: 12, year: 2026, finalAmount: 15000, status: "approved" }],
      printAlerts: [{ orderId: 10, type: "balance", message: "₹500 pending" }]
    });
    assert.deepEqual(staffBellFinancial, [], "Ordinary staff must NEVER see loan/EMI/pending-payment notifications");
  });
});
