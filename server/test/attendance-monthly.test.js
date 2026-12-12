import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let techAToken;
let techAStaffId;
let techBStaffId;
let mgrCo2Token;

before(async () => {
  const adminLogin = await api.post("/auth/login", {
    email: "owner@jkcompy.local",
    password: "Admin-Test-Pass-1"
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const techARes = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Attendance Staff A",
      email: "att.a@jkcompy.local",
      role: "technician",
      password: "Tech-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(techARes.status, 201);
  techAToken = (
    await api.post("/auth/login", { email: "att.a@jkcompy.local", password: "Tech-Test-Pass-1" })
  ).body.token;

  const techBRes = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Attendance Staff B",
      email: "att.b@jkcompy.local",
      role: "technician",
      password: "Tech-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(techBRes.status, 201);

  const teamList = await api.get("/team", { token: adminToken });
  techAStaffId = teamList.body.find((s) => s.email === "att.a@jkcompy.local")?.id;
  techBStaffId = teamList.body.find((s) => s.email === "att.b@jkcompy.local")?.id;
  assert.ok(techAStaffId && techBStaffId);

  const mgrRes = await api.post(
    "/team",
    {
      companyId: 2,
      fullName: "Co2 Manager",
      email: "att.mgr2@jkcompy.local",
      role: "manager",
      password: "Mgr-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(mgrRes.status, 201);
  mgrCo2Token = (
    await api.post("/auth/login", { email: "att.mgr2@jkcompy.local", password: "Mgr-Test-Pass-1" })
  ).body.token;

  // Seed multi-day attendance logs in November 2026 + an October log that must be excluded
  const { readDb, writeDb } = await import("../src/data/store.js");
  const db = readDb();
  db.attendanceLogs.push(
    // Full day: 9:00 AM -> 6:00 PM = 540 mins (9h 00m, 1.0 unit)
    {
      id: 9001,
      companyId: 1,
      companyName: "Edukkit",
      staffId: techAStaffId,
      staffName: "Attendance Staff A",
      date: "2026-11-02",
      status: "Present",
      checkIn: "9:00 AM",
      checkOut: "6:00 PM"
    },
    // Half day approved: 9:00 AM -> 4:00 PM = 420 mins (7h 00m, 0.5 unit)
    {
      id: 9002,
      companyId: 1,
      companyName: "Edukkit",
      staffId: techAStaffId,
      staffName: "Attendance Staff A",
      date: "2026-11-03",
      status: "Present",
      checkIn: "9:00 AM",
      checkOut: "4:00 PM"
    },
    // Leave day: 0 mins
    {
      id: 9003,
      companyId: 1,
      companyName: "Edukkit",
      staffId: techAStaffId,
      staffName: "Attendance Staff A",
      date: "2026-11-04",
      status: "Leave",
      checkIn: "9:00 AM",
      checkOut: ""
    },
    // Different month (October) - must NOT appear in November report
    {
      id: 9004,
      companyId: 1,
      companyName: "Edukkit",
      staffId: techAStaffId,
      staffName: "Attendance Staff A",
      date: "2026-10-28",
      status: "Present",
      checkIn: "9:00 AM",
      checkOut: "6:00 PM"
    },
    // Staff B full day in November
    {
      id: 9005,
      companyId: 1,
      companyName: "Edukkit",
      staffId: techBStaffId,
      staffName: "Attendance Staff B",
      date: "2026-11-05",
      status: "Present",
      checkIn: "9:30 AM",
      checkOut: "6:30 PM"
    }
  );
  writeDb(db);
});

after(() => server.close());

describe("Monthly Attendance & Total Worked Hours Report", () => {
  it("computes accurate monthly attendance counts, total worked hours, payable units, and filters by month", async () => {
    const res = await api.get("/staff-tracking/monthly-report?month=11&year=2026&companyId=1", {
      token: adminToken
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.month, 11);
    assert.equal(res.body.year, 2026);

    const rowA = res.body.staffRows.find((r) => Number(r.staffId) === Number(techAStaffId));
    assert.ok(rowA);
    assert.equal(rowA.daysPresent, 2);
    assert.equal(rowA.leaveDays, 1);
    assert.equal(rowA.fullDays, 1);
    assert.equal(rowA.halfDays, 1);
    assert.equal(rowA.payableUnits, 1.5);
    assert.equal(rowA.totalWorkedMinutes, 960); // 540 + 420
    assert.equal(rowA.totalWorkedDuration, "16h 00m");
    assert.equal(rowA.totalWorkedHours, 16);
    assert.equal(rowA.averageDailyHours, 8);

    const rowB = res.body.staffRows.find((r) => Number(r.staffId) === Number(techBStaffId));
    assert.ok(rowB);
    assert.equal(rowB.daysPresent, 1);
    assert.equal(rowB.totalWorkedMinutes, 540);
    assert.equal(rowB.totalWorkedDuration, "9h 00m");

    assert.equal(res.body.totals.totalDaysPresent, 3);
    assert.equal(res.body.totals.totalLeaveDays, 1);
    assert.equal(res.body.totals.totalWorkedMinutes, 1500);
    assert.equal(res.body.totals.totalWorkedDuration, "25h 00m");
    assert.equal(res.body.totals.totalPayableUnits, 2.5);
  });

  it("restricts ordinary technician callers to only their own monthly summary", async () => {
    const res = await api.get("/staff-tracking/monthly-report?month=11&year=2026", {
      token: techAToken
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.staffRows.length, 1);
    assert.equal(Number(res.body.staffRows[0].staffId), Number(techAStaffId));
    assert.equal(res.body.staffRows[0].totalWorkedDuration, "16h 00m");
  });

  it("enforces company isolation for non-admin managers", async () => {
    const res = await api.get("/staff-tracking/monthly-report?month=11&year=2026&companyId=1", {
      token: mgrCo2Token,
      headers: { "x-company-id": "1" }
    });
    assert.equal(res.status, 200);
    assert.ok(res.body.staffRows.every((r) => Number(r.companyId) === 2));
    assert.equal(res.body.staffRows.some((r) => Number(r.staffId) === Number(techAStaffId)), false);
  });
});
