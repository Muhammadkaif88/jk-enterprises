import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let techToken;
let staffA;
let staffB;
let deviceId;
let deviceKey;

before(async () => {
  const adminLogin = await api.post("/auth/login", {
    email: "owner@jkcompy.local",
    password: "Admin-Test-Pass-1"
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const techCreate = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "RFID Tech A",
      email: "rfid.a@jkcompy.local",
      role: "technician",
      password: "Tech-Rfid-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(techCreate.status, 201);
  staffA = techCreate.body;

  const techBCreate = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "RFID Tech B",
      email: "rfid.b@jkcompy.local",
      role: "technician",
      password: "Tech-Rfid-Pass-2"
    },
    { token: adminToken }
  );
  assert.equal(techBCreate.status, 201);
  staffB = techBCreate.body;

  techToken = (
    await api.post("/auth/login", {
      email: "rfid.a@jkcompy.local",
      password: "Tech-Rfid-Pass-1"
    })
  ).body.token;
});

after(() => server.close());

describe("RFID Attendance Hardware Scanner & Unified Check-In/Out", () => {
  it("enforces device key auth and admin-only setup controls", async () => {
    const unauthScan = await api.post("/staff-tracking/rfid/scan", { cardUid: "AABBCCDD" });
    assert.equal(unauthScan.status, 401);

    const techDeviceCreate = await api.post(
      "/staff-tracking/rfid/devices",
      { name: "Blocked Scanner" },
      { token: techToken }
    );
    assert.equal(techDeviceCreate.status, 403);

    const createDev = await api.post(
      "/staff-tracking/rfid/devices",
      { name: "Reception ESP32", companyId: 1 },
      { token: adminToken }
    );
    assert.equal(createDev.status, 201);
    deviceId = createDev.body.device.id;
    deviceKey = createDev.body.deviceKey;
    assert.ok(deviceKey.startsWith("rfid_"));

    // Config & export must never expose raw deviceKey
    const configRes = await api.get("/staff-tracking/rfid/config", { token: adminToken });
    assert.equal(configRes.status, 200);
    assert.ok(!JSON.stringify(configRes.body).includes(deviceKey));

    const exportRes = await api.get("/admin/export", { token: adminToken });
    assert.equal(exportRes.status, 200);
    assert.ok(!JSON.stringify(exportRes.body).includes(deviceKey));
  });

  it("captures unregistered scans and enforces unique card assignment", async () => {
    const unknownRes = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "de:ad:be:ef" })
    });
    assert.equal(unknownRes.status, 404);
    const unknownBody = await unknownRes.json();
    assert.equal(unknownBody.action, "unregistered");
    assert.equal(unknownBody.cardUid, "DEADBEEF");

    const cfgAfterUnknown = await api.get("/staff-tracking/rfid/config", { token: adminToken });
    assert.equal(cfgAfterUnknown.body.settings.lastUnmappedScan.cardUid, "DEADBEEF");

    const assignA = await api.put(
      "/staff-tracking/rfid/assign",
      { staffId: staffA.id, rfidUid: "de:ad:be:ef" },
      { token: adminToken }
    );
    assert.equal(assignA.status, 200);
    assert.equal(assignA.body.rfidUid, "DEADBEEF");

    const duplicateB = await api.put(
      "/staff-tracking/rfid/assign",
      { staffId: staffB.id, rfidUid: "DEADBEEF" },
      { token: adminToken }
    );
    assert.equal(duplicateB.status, 400);

    const assignB = await api.put(
      "/staff-tracking/rfid/assign",
      { staffId: staffB.id, rfidUid: "11223344" },
      { token: adminToken }
    );
    assert.equal(assignB.status, 200);
  });

  it("handles Check-In, Anti-Bounce Cooldown, Late detection, and Check-Out with worked hours", async () => {
    // 2026-12-16 09:15 AM IST == 2026-12-16T03:45:00.000Z (before 9:30 AM grace -> Present)
    const inTimeIso = "2026-12-16T03:45:00.000Z";
    const bounceTimeIso = "2026-12-16T03:50:00.000Z"; // +5m (< 15m cooldown)
    const outTimeIso = "2026-12-16T13:00:00.000Z"; // 06:30 PM IST (+9h 15m -> Full Day Approved)

    const scanIn = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "DEADBEEF", timestampIso: inTimeIso })
    });
    assert.equal(scanIn.status, 201);
    const inBody = await scanIn.json();
    assert.equal(inBody.action, "check_in");
    assert.equal(inBody.status, "Present");
    assert.equal(inBody.record.source, "rfid");

    const scanBounce = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "DEADBEEF", timestampIso: bounceTimeIso })
    });
    assert.equal(scanBounce.status, 200);
    const bounceBody = await scanBounce.json();
    assert.equal(bounceBody.action, "already_checked_in");
    assert.equal(bounceBody.record.checkOut, "");

    const scanOut = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "DEADBEEF", timestampIso: outTimeIso })
    });
    assert.equal(scanOut.status, 200);
    const outBody = await scanOut.json();
    assert.equal(outBody.action, "check_out");
    assert.equal(outBody.workedDuration, "9h 15m");
    assert.equal(outBody.record.dayApprovalStatus, "Full Day Approved");

    // Staff B taps at 10:05 AM IST -> Late
    const lateTimeIso = "2026-12-16T04:35:00.000Z";
    const lateScan = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "11223344", timestampIso: lateTimeIso })
    });
    assert.equal(lateScan.status, 201);
    const lateBody = await lateScan.json();
    assert.equal(lateBody.status, "Late");

    // Verify revoked device key is rejected immediately
    const delRes = await api.del(`/staff-tracking/rfid/devices/${deviceId}`, { token: adminToken });
    assert.equal(delRes.status, 204);

    const revokedScan = await fetch(`${base}/staff-tracking/rfid/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-rfid-device-key": deviceKey
      },
      body: JSON.stringify({ cardUid: "DEADBEEF" })
    });
    assert.equal(revokedScan.status, 401);
  });
});
