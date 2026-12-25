import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let accountantUser;
let staffHourly;
let staffCustomRate;

async function createAndLogin({ fullName, email, role, staffCategory, dailyWage = 800, hourlyRate = 0 }) {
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
      dailyWage,
      hourlyRate
    },
    { token: adminToken }
  );
  assert.equal(created.status, 201);
  const login = await api.post("/auth/login", { email, password: "Password123!" });
  assert.equal(login.status, 200);
  return { staff: created.body, token: login.body.token, user: login.body.user };
}

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;

  accountantUser = await createAndLogin({
    fullName: "Payroll Accountant",
    email: "payroll.acc@example.com",
    role: "technician",
    staffCategory: "Accountant",
    dailyWage: 900
  });

  staffHourly = await createAndLogin({
    fullName: "Arjun R",
    email: "arjun.payroll@example.com",
    role: "technician",
    staffCategory: "Trainer",
    dailyWage: 800,
    hourlyRate: 0
  });

  staffCustomRate = await createAndLogin({
    fullName: "Meera K",
    email: "meera.payroll@example.com",
    role: "technician",
    staffCategory: "Trainer",
    dailyWage: 1000,
    hourlyRate: 200
  });

  // Mock December 2026 attendance logs with Check-In / Check-Out times
  const decLogs = [
    // Arjun: Dec 1 -> 9:00 AM - 5:30 PM (8h 30m = 510 mins)
    { companyId: 1, staffId: staffHourly.staff.id, date: "2026-12-01", status: "Present", checkIn: "9:00 AM", checkOut: "5:30 PM" },
    // Arjun: Dec 2 -> 9:15 AM - 6:15 PM (9h 00m = 540 mins)
    { companyId: 1, staffId: staffHourly.staff.id, date: "2026-12-02", status: "Present", checkIn: "9:15 AM", checkOut: "6:15 PM" },
    // Arjun: Dec 3 -> Leave (0 hours, 0 pay)
    { companyId: 1, staffId: staffHourly.staff.id, date: "2026-12-03", status: "Leave" },
    // Meera: Dec 1 -> 10:00 AM - 3:00 PM (5h 00m = 300 mins @ custom Rs.200/hr = Rs.1000)
    { companyId: 1, staffId: staffCustomRate.staff.id, date: "2026-12-01", status: "Present", checkIn: "10:00 AM", checkOut: "3:00 PM" }
  ];

  for (const log of decLogs) {
    const res = await api.post(
      "/staff-tracking/attendance",
      { companyId: log.companyId, staffId: log.staffId, status: log.status },
      { token: adminToken }
    );
    assert.equal(res.status, 201);
    const updated = await api.put(
      `/staff-tracking/attendance/${res.body.id}`,
      {
        staffId: log.staffId,
        date: log.date,
        status: log.status,
        checkIn: log.checkIn || "",
        checkOut: log.checkOut || ""
      },
      { token: adminToken }
    );
    assert.equal(updated.status, 200);
  }
});

after(() => server.close());

describe("Time & Attendance Payroll (Hours Worked + Days Worked + Approval & Payment)", () => {
  it("calculates worked hours, days worked, hourly pay even with companyId=all, preserves adjustments, approves and logs Finance payout", async () => {
    // 1. Sync salaries in Hours Worked mode with companyId: "all"
    const calc = await api.post(
      "/salaries/calculate",
      {
        month: 12,
        year: 2026,
        companyId: "all",
        payBasis: "hours",
        standardHoursPerDay: 8
      },
      { token: adminToken }
    );
    assert.equal(calc.status, 200);
    assert.equal(calc.body.payBasis, "hours");

    const listRes = await api.get("/salaries?month=12&year=2026", { token: adminToken });
    assert.equal(listRes.status, 200);

    const arjunRow = listRes.body.find((s) => Number(s.staffId) === Number(staffHourly.staff.id));
    assert.ok(arjunRow, "Arjun salary row should be created");
    assert.equal(arjunRow.daysPresent, 2);
    assert.equal(arjunRow.leaveDays, 1);
    assert.equal(arjunRow.totalWorkedMinutes, 1050);
    assert.equal(arjunRow.totalWorkedHours, 17.5);
    assert.equal(arjunRow.totalWorkedDuration, "17h 30m");
    assert.equal(arjunRow.hourlyRate, 100); // 800 dailyWage / 8 stdHours
    assert.equal(arjunRow.baseAmount, 1750); // 17.5 * 100
    assert.equal(arjunRow.finalAmount, 1750);

    const meeraRow = listRes.body.find((s) => Number(s.staffId) === Number(staffCustomRate.staff.id));
    assert.ok(meeraRow, "Meera salary row should be created");
    assert.equal(meeraRow.daysPresent, 1);
    assert.equal(meeraRow.totalWorkedHours, 5);
    assert.equal(meeraRow.totalWorkedDuration, "5h 00m");
    assert.equal(meeraRow.hourlyRate, 200); // explicit custom hourlyRate
    assert.equal(meeraRow.baseAmount, 1000);

    // 2. Apply Bonus & Deduction to Arjun and verify finalAmount updates & survives re-sync
    const patched = await api.call("PATCH", `/salaries/${arjunRow.id}`, {
      body: { bonus: 250, deduction: 50 },
      token: adminToken
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.finalAmount, 1950);

    const resync = await api.post(
      "/salaries/calculate",
      { month: 12, year: 2026, companyId: 1, payBasis: "hours", standardHoursPerDay: 8 },
      { token: adminToken }
    );
    assert.equal(resync.status, 200);
    const afterResync = resync.body.salaries.find((s) => s.id === arjunRow.id);
    assert.equal(afterResync.finalAmount, 1950, "re-syncing unpaid salary must preserve bonus/deduction in finalAmount");

    // 3. Approve -> Mark as Paid (by Accountant) -> verifies Finance expense log
    const approved = await api.post(`/salaries/${arjunRow.id}/approve`, {}, { token: accountantUser.token });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, "approved");

    const paid = await api.post(`/salaries/${arjunRow.id}/pay`, {}, { token: accountantUser.token });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.salary.status, "paid");
    assert.equal(paid.body.financeEntry.transactionType, "expense");
    assert.equal(paid.body.financeEntry.category, "Salary");
    assert.equal(paid.body.financeEntry.amount, 1950);
    assert.match(paid.body.financeEntry.description, /17\.5 hrs/);

    // Paid row cannot be edited or overwritten
    const editPaidFail = await api.call("PATCH", `/salaries/${arjunRow.id}`, {
      body: { bonus: 999 },
      token: adminToken
    });
    assert.equal(editPaidFail.status, 400);

    // 4. Technician only sees own salary and cannot approve/calculate
    const techList = await api.get("/salaries?month=12&year=2026", { token: staffHourly.token });
    assert.equal(techList.status, 200);
    assert.equal(techList.body.length, 1);
    assert.equal(techList.body[0].staffId, staffHourly.staff.id);

    const techCalcFail = await api.post("/salaries/calculate", { month: 12, year: 2026 }, { token: staffHourly.token });
    assert.equal(techCalcFail.status, 403);
  });
});
