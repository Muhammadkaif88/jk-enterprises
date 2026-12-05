import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

// Every read endpoint of the app. The point: none may crash (500) or be unexpectedly refused
// for an admin after the authentication change, and none may leak password data to anyone.
const READ_ENDPOINTS = [
  "/companies", "/overview", "/inventory", "/finance", "/finance/summary", "/billing",
  "/investments", "/projects", "/notes", "/team", "/tasks", "/staff-tracking/attendance",
  "/staff-tracking/doubts", "/staff-tracking/complaints", "/staff-tracking/summary",
  "/salaries", "/recycle-bin", "/revenue-summary", "/print-orders", "/print-orders/alerts",
  "/master-data", "/auth/pending", "/admin/export"
];

let adminToken;
let workerToken;

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  adminToken = login.body.token;

  const reg = await api.post("/auth/register", { email: "w@example.com", password: "Password-12345", fullName: "Worker W" });
  await api.post(`/auth/pending/${reg.body.id}/approve`, { companyId: 1, accessProfile: "Trainer" }, { token: adminToken });
  workerToken = (await api.post("/auth/login", { email: "w@example.com", password: "Password-12345" })).body.token;
});

after(() => server.close());

describe("admin can still read every part of the app", () => {
  for (const url of READ_ENDPOINTS) {
    it(`GET ${url}`, async () => {
      const res = await api.get(url, { token: adminToken });
      assert.ok(res.status === 200, `${url} returned ${res.status}: ${JSON.stringify(res.body).slice(0, 200)}`);
    });
  }
});

describe("an ordinary staff member never gets a server error or password data", () => {
  for (const url of READ_ENDPOINTS) {
    it(`GET ${url}`, async () => {
      const res = await api.get(url, { token: workerToken });
      assert.ok([200, 403].includes(res.status), `${url} returned ${res.status}`);
      if (res.status === 200) {
        assert.equal(JSON.stringify(res.body).includes("scrypt$"), false, `${url} leaked a password hash`);
      }
    });
  }
});

describe("tasks: a technician can only move tasks assigned to them (identity comes from the token)", () => {
  let mine, theirs;

  before(async () => {
    // a second ordinary staff member so there is a task that is NOT the worker's
    const reg = await api.post("/auth/register", { email: "other@example.com", password: "Password-12345", fullName: "Other O" });
    await api.post(`/auth/pending/${reg.body.id}/approve`, { companyId: 1, accessProfile: "Trainer" }, { token: adminToken });

    const team = await api.get("/team", { token: adminToken });
    const worker = team.body.find((m) => m.email === "w@example.com");
    const other = team.body.find((m) => m.email === "other@example.com");
    assert.ok(worker && other, "staff profiles missing");

    mine = (await api.post("/tasks", { title: "Worker task", assigneeId: worker.id, companyId: 1 }, { token: adminToken })).body;
    theirs = (await api.post("/tasks", { title: "Other task", assigneeId: other.id, companyId: 1 }, { token: adminToken })).body;
    assert.ok(mine.id && theirs.id);
  });

  it("can move their own task to In Progress", async () => {
    const res = await api.put(`/tasks/${mine.id}`, { status: "in-progress" }, { token: workerToken });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, "in-progress");
  });

  it("cannot touch someone else's task", async () => {
    const res = await api.put(`/tasks/${theirs.id}`, { status: "in-progress" }, { token: workerToken });
    assert.equal(res.status, 403);
  });

  it("cannot mark their own task Done (only In Progress / Review)", async () => {
    const res = await api.put(`/tasks/${mine.id}`, { status: "done" }, { token: workerToken });
    assert.equal(res.status, 403);
  });

  it("claiming to be the other person via headers changes nothing", async () => {
    const res = await api.put(`/tasks/${theirs.id}`, { status: "review" }, {
      token: workerToken,
      headers: { "x-user-email": "other@example.com", "x-user-name": "Other O", "x-role": "manager" }
    });
    assert.equal(res.status, 403);
  });
});

describe("staff tracking does not crash for ordinary staff", () => {
  it("attendance endpoint responds without a server error", async () => {
    const res = await api.post("/staff-tracking/attendance", { status: "present", date: new Date().toISOString().slice(0, 10) }, { token: workerToken });
    assert.notEqual(res.status, 500);
  });
});
