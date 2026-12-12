import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
const { signSession } = await import("../src/security/session.js");

const ADMIN = { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" };
let adminToken;
let adminUser;

async function loginAs(email, password) {
  const res = await api.post("/auth/login", { email, password });
  return res;
}

// Create an approved account through the REAL flow: register -> admin approves -> login.
async function makeUser(email, accessProfile, companyId = 1) {
  const password = "Password-12345";
  const reg = await api.post("/auth/register", { email, password, fullName: `User ${email}`, phone: "9999999999" });
  assert.equal(reg.status, 201, `register ${email}: ${JSON.stringify(reg.body)}`);
  const approve = await api.post(`/auth/pending/${reg.body.id}/approve`, { companyId, accessProfile }, { token: adminToken });
  assert.equal(approve.status, 200, `approve ${email}: ${JSON.stringify(approve.body)}`);
  const login = await loginAs(email, password);
  assert.equal(login.status, 200);
  return { id: reg.body.id, token: login.body.token, password };
}

before(async () => {
  const res = await loginAs(ADMIN.email, ADMIN.password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  adminToken = res.body.token;
  adminUser = res.body.user;
});

after(() => server.close());

describe("API requires a verified session", () => {
  const protectedCalls = [
    ["GET", "/companies"],
    ["GET", "/master-data"],
    ["PUT", "/master-data"],
    ["POST", "/admin/import"],
    ["GET", "/admin/export"],
    ["GET", "/overview"],
    ["GET", "/team"],
    ["GET", "/salaries"],
    ["POST", "/companies"],
    ["GET", "/finance"]
  ];

  for (const [method, url] of protectedCalls) {
    it(`${method} ${url} without a token -> 401`, async () => {
      const res = await api.call(method, url, { body: method === "GET" ? undefined : {} });
      assert.equal(res.status, 401);
    });
  }

  it("forged identity headers WITHOUT a token do not authenticate (the old hole)", async () => {
    const res = await api.get("/companies", {
      headers: { "x-user-email": ADMIN.email, "x-role": "admin", "x-user-name": "Owner" }
    });
    assert.equal(res.status, 401);
  });

  it("the old 'fake-jwt' style token is rejected", async () => {
    const res = await api.get("/companies", { token: `fake-jwt-for-${adminUser.id}` });
    assert.equal(res.status, 401);
  });

  it("a token with a tampered signature is rejected", async () => {
    const [payload, sig] = adminToken.split(".");
    const flipped = sig.slice(0, -2) + (sig.endsWith("AA") ? "BB" : "AA");
    assert.equal((await api.get("/companies", { token: `${payload}.${flipped}` })).status, 401);
  });

  it("an ordinary user's token cannot be edited to point at the admin (signature reuse)", async () => {
    const worker = await makeUser("sigreuse@example.com", "Freelancer");
    const [, workerSignature] = worker.token.split(".");
    const adminPayload = Buffer.from(JSON.stringify({ v: 1, uid: adminUser.id, iat: 1, exp: 99999999999 })).toString("base64url");
    const forged = `${adminPayload}.${workerSignature}`;
    assert.equal((await api.get("/companies", { token: forged })).status, 401);
    assert.equal((await api.get("/admin/export", { token: forged })).status, 401);
  });

  it("an expired token is rejected", async () => {
    const old = signSession({ id: adminUser.id }, Date.now() - 10 * 24 * 3600 * 1000);
    assert.equal((await api.get("/companies", { token: old })).status, 401);
  });

  it("a valid token for a user that no longer exists is rejected", async () => {
    const ghost = signSession({ id: 424242 });
    assert.equal((await api.get("/companies", { token: ghost })).status, 401);
  });

  it("health check stays public", async () => {
    assert.equal((await api.get("/health")).status, 200);
  });
});

describe("login", () => {
  it("rejects a wrong password and an unknown email with the same message", async () => {
    const wrong = await loginAs(ADMIN.email, "nope-nope-nope");
    const unknown = await loginAs("nobody@example.com", "whatever-123");
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.message, unknown.body.message);
  });

  it("returns a token and never returns password data", async () => {
    const res = await loginAs(ADMIN.email.toUpperCase(), ADMIN.password); // email is case-insensitive
    assert.equal(res.status, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.user.password, undefined);
    assert.equal(JSON.stringify(res.body).includes("scrypt$"), false);
  });

  it("blocks an account that has not been approved", async () => {
    await api.post("/auth/register", { email: "pending@example.com", password: "Password-12345", fullName: "Pending" });
    const res = await loginAs("pending@example.com", "Password-12345");
    assert.equal(res.status, 403);
  });

  it("rate-limits repeated failures for one account (429)", async () => {
    let last;
    for (let i = 0; i < 9; i++) last = await loginAs("victim@example.com", `wrong-${i}`);
    assert.equal(last.status, 429);
  });
});

describe("passwords", () => {
  it("registration validates input", async () => {
    assert.equal((await api.post("/auth/register", { email: "bad", password: "Password-12345", fullName: "A" })).status, 400);
    assert.equal((await api.post("/auth/register", { email: "short@example.com", password: "123", fullName: "A" })).status, 400);
    assert.equal((await api.post("/auth/register", { email: "noname@example.com", password: "Password-12345", fullName: " " })).status, 400);
  });

  it("duplicate email is rejected regardless of case", async () => {
    await api.post("/auth/register", { email: "dupe@example.com", password: "Password-12345", fullName: "Dupe" });
    const again = await api.post("/auth/register", { email: "DUPE@example.com", password: "Password-12345", fullName: "Dupe 2" });
    assert.equal(again.status, 400);
  });

  it("stored passwords are salted hashes, never plain text", async () => {
    await makeUser("hashcheck@example.com", "Freelancer");
    const exported = await api.get("/admin/export", { token: adminToken });
    assert.equal(exported.status, 200);
    const text = JSON.stringify(exported.body);
    assert.equal(text.includes("Password-12345"), false, "plain-text password found in data");
    assert.equal(text.includes("Admin-Test-Pass-1"), false, "admin plain-text password found in data");
    for (const user of exported.body.users) {
      assert.ok(String(user.password).startsWith("scrypt$"), `user ${user.email} is not hashed`);
    }
  });

  it("the pending-users list never exposes passwords", async () => {
    await api.post("/auth/register", { email: "listme@example.com", password: "Password-12345", fullName: "List Me" });
    const res = await api.get("/auth/pending", { token: adminToken });
    assert.equal(res.status, 200);
    assert.ok(res.body.length >= 1);
    assert.equal(JSON.stringify(res.body).includes("password"), false);
  });

  it("a backup containing plain-text passwords is restored with them hashed, and those users can log in", async () => {
    const exported = await api.get("/admin/export", { token: adminToken });
    const backup = exported.body;
    backup.users.push({
      id: 777, email: "legacy@example.com", password: "legacy-plain-pass", fullName: "Legacy",
      role: "technician", staffCategory: "Freelancer", companyId: 1, companyName: "Edukkit",
      approvalStatus: "approved", createdAt: new Date().toISOString()
    });
    assert.equal((await api.post("/admin/import", backup, { token: adminToken })).status, 200);

    const stored = await api.get("/admin/export", { token: adminToken });
    const legacy = stored.body.users.find((u) => u.email === "legacy@example.com");
    assert.ok(legacy.password.startsWith("scrypt$"), "restored password was not hashed");
    assert.equal(JSON.stringify(stored.body).includes("legacy-plain-pass"), false);
    assert.equal((await loginAs("legacy@example.com", "legacy-plain-pass")).status, 200);
    assert.equal((await loginAs("legacy@example.com", "not-the-password")).status, 401);
  });
});

describe("roles are decided by the server, not by the browser", () => {
  let tech;
  let manager;

  before(async () => {
    tech = await makeUser("tech@example.com", "Freelancer");
    manager = await makeUser("manager@example.com", "manager");
  });

  it("a technician cannot use admin routes even while claiming x-role: admin", async () => {
    const forged = { "x-role": "admin", "x-user-email": ADMIN.email };
    assert.equal((await api.post("/companies", { name: "Hack Co" }, { token: tech.token, headers: forged })).status, 403);
    assert.equal((await api.del("/companies/2", { token: tech.token, headers: forged })).status, 403);
    assert.equal((await api.put("/master-data", { categories: [] }, { token: tech.token, headers: forged })).status, 403);
    assert.equal((await api.post("/admin/import", {}, { token: tech.token, headers: forged })).status, 403);
    assert.equal((await api.get("/admin/export", { token: tech.token, headers: forged })).status, 403);
  });

  it("a technician can still read what the app needs", async () => {
    assert.equal((await api.get("/companies", { token: tech.token })).status, 200);
    assert.equal((await api.get("/master-data", { token: tech.token })).status, 200);
  });

  it("a manager can read the team but cannot manage companies or master data", async () => {
    assert.equal((await api.get("/team", { token: manager.token })).status, 200);
    assert.equal((await api.post("/companies", { name: "Mgr Co" }, { token: manager.token })).status, 403);
    assert.equal((await api.put("/master-data", { categories: [] }, { token: manager.token })).status, 403);
  });

  it("a manager cannot promote themselves to admin or change roles/passwords", async () => {
    const team = await api.get("/team", { token: manager.token });
    const self = team.body.find((m) => m.email === "manager@example.com");
    assert.ok(self, "manager staff profile not found");

    const promote = await api.put(`/team/${self.id}`, { ...self, role: "admin" }, { token: manager.token });
    assert.equal(promote.status, 403);

    const reset = await api.put(`/team/${self.id}`, { ...self, password: "NewPassword-999" }, { token: manager.token });
    assert.equal(reset.status, 403);

    const category = await api.put(`/team/${self.id}`, { ...self, staffCategory: "Accountant" }, { token: manager.token });
    assert.equal(category.status, 403);

    // still an ordinary manager afterwards
    const check = await api.get("/admin/export", { token: manager.token });
    assert.equal(check.status, 403);
  });

  it("a manager CAN still edit ordinary details (whole row sent back unchanged)", async () => {
    const team = await api.get("/team", { token: manager.token });
    const target = team.body.find((m) => m.email === "tech@example.com");
    const res = await api.put(`/team/${target.id}`, { ...target, phone: "8888888888" }, { token: manager.token });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  });

  it("a manager cannot edit or take over an admin account", async () => {
    const team = await api.get("/team", { token: manager.token });
    const owner = team.body.find((m) => m.email === ADMIN.email);
    if (!owner) return; // seed has no staff profile for the owner in this run
    const res = await api.put(`/team/${owner.id}`, { ...owner, password: "TakeOver-12345" }, { token: manager.token });
    assert.equal(res.status, 403);
    assert.equal((await loginAs(ADMIN.email, "TakeOver-12345")).status, 401);
    assert.equal((await loginAs(ADMIN.email, ADMIN.password)).status, 200);
  });
});

describe("removed staff lose access immediately", () => {
  it("a staff member moved to the recycle bin can no longer use their token or log in", async () => {
    const worker = await makeUser("leaver@example.com", "Freelancer");
    assert.equal((await api.get("/companies", { token: worker.token })).status, 200);

    const team = await api.get("/team", { token: adminToken });
    const profile = team.body.find((m) => m.email === "leaver@example.com");
    const removed = await api.del(`/team/${profile.id}`, { token: adminToken });
    assert.ok([200, 204].includes(removed.status), `delete returned ${removed.status}`);

    assert.equal((await api.get("/companies", { token: worker.token })).status, 401);
    assert.equal((await loginAs("leaver@example.com", worker.password)).status, 403);
  });
});

describe("restore (import) safety", () => {
  it("rejects malformed backups", async () => {
    assert.equal((await api.post("/admin/import", [], { token: adminToken })).status, 400);
    assert.equal((await api.post("/admin/import", { companies: [], users: [], staff: [] }, { token: adminToken })).status, 400);
    assert.equal((await api.post("/admin/import", { companies: [{ id: 1 }], users: [] }, { token: adminToken })).status, 400);
  });

  it("rejects a backup that would leave nobody able to log in", async () => {
    const exported = await api.get("/admin/export", { token: adminToken });
    const noAdmin = { ...exported.body, users: exported.body.users.filter((u) => u.role !== "admin") };
    const res = await api.post("/admin/import", noAdmin, { token: adminToken });
    assert.equal(res.status, 400);
    assert.equal((await loginAs(ADMIN.email, ADMIN.password)).status, 200);
  });

  it("accepts a valid backup and the admin can still log in afterwards", async () => {
    const exported = await api.get("/admin/export", { token: adminToken });
    assert.equal((await api.post("/admin/import", exported.body, { token: adminToken })).status, 200);
    assert.equal((await loginAs(ADMIN.email, ADMIN.password)).status, 200);
  });
});

describe("company management still works (regression)", () => {
  it("admin can create, archive and delete an empty company; companies with data are protected", async () => {
    const created = await api.post("/companies", { name: "Phase Zero Test Co" }, { token: adminToken });
    assert.equal(created.status, 201);
    const id = created.body.id;

    assert.equal((await api.post("/companies", { name: "phase zero test co" }, { token: adminToken })).status, 409);
    assert.equal((await api.post(`/companies/${id}/archive`, {}, { token: adminToken })).status, 200);
    assert.equal((await api.post(`/companies/${id}/restore`, {}, { token: adminToken })).status, 200);
    assert.equal((await api.del(`/companies/${id}`, { token: adminToken })).status, 204);

    const blocked = await api.del("/companies/1", { token: adminToken });
    assert.equal(blocked.status, 409);
  });
});

describe("removing a company that exists in an older database (e.g. Qisa Cafe)", () => {
  it("is possible from the Companies screen once it holds no data, and it stays gone", async () => {
    const exported = await api.get("/admin/export", { token: adminToken });
    const backup = exported.body;
    backup.companies.push({ id: 3, name: "Qisa Cafe", code: "qisa-cafe", address: "x", phone: "", email: "", totalValuation: 0 });
    assert.equal((await api.post("/admin/import", backup, { token: adminToken })).status, 200);

    const before = await api.get("/companies", { token: adminToken });
    assert.ok(before.body.some((c) => c.name === "Qisa Cafe"), "an existing company must not be removed automatically");

    assert.equal((await api.del("/companies/3", { token: adminToken })).status, 204);
    const after = await api.get("/companies", { token: adminToken });
    assert.equal(after.body.some((c) => c.name === "Qisa Cafe"), false);
    // the app seeds only Edukkit, 3D.Objex and MalluTechneer
    assert.equal(after.body.some((c) => c.code === "qisa-cafe"), false);
  });
});

describe("company scoping uses the verified user", () => {
  it("a non-admin cannot read another company's data by asking for it", async () => {
    const worker = await makeUser("scoped@example.com", "Freelancer", 1);
    const other = await api.get("/finance?companyId=2", { token: worker.token, headers: { "x-company-id": "2" } });
    // either denied outright, or silently scoped back to their own company - never company 2
    if (other.status === 200) {
      assert.ok(other.body.every((row) => Number(row.companyId) === 1), "leaked another company's records");
    } else {
      assert.ok([401, 403].includes(other.status));
    }
  });
});

describe("seed data hygiene", () => {
  it("seeded companies do not include hardcoded bank, UPI, or phone details", async () => {
    const res = await api.get("/companies", { token: adminToken });
    assert.equal(res.status, 200);
    for (const company of res.body) {
      assert.equal(company.bankName || "", "", `${company.name} should not seed bankName`);
      assert.equal(company.accountNumber || "", "", `${company.name} should not seed accountNumber`);
      assert.equal(company.ifsc || "", "", `${company.name} should not seed ifsc`);
      assert.equal(company.upiId || "", "", `${company.name} should not seed upiId`);
      assert.equal(company.phone || "", "", `${company.name} should not seed phone`);
    }
  });
});
