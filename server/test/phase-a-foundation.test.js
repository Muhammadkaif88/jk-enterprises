import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let techUser;
let techToken;
let managerUser;
let managerToken;

before(async () => {
  const adminLogin = await api.post("/auth/login", {
    email: "owner@jkcompy.local",
    password: "Admin-Test-Pass-1"
  });
  assert.equal(adminLogin.status, 200);
  assert.ok(adminLogin.body.rbac?.isSuperAdmin);
  adminToken = adminLogin.body.token;

  const techRes = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Phase A Tech",
      email: "phasea.tech@jkcompy.local",
      role: "technician",
      password: "Tech-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(techRes.status, 201);
  techUser = techRes.body;
  const techLogin = await api.post("/auth/login", {
    email: "phasea.tech@jkcompy.local",
    password: "Tech-Test-Pass-1"
  });
  assert.equal(techLogin.status, 200);
  techToken = techLogin.body.token;

  const mgrRes = await api.post(
    "/team",
    {
      companyId: 2,
      fullName: "Phase A Manager Co2",
      email: "phasea.mgr@jkcompy.local",
      role: "manager",
      password: "Mgr-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(mgrRes.status, 201);
  managerUser = mgrRes.body;
  managerToken = (
    await api.post("/auth/login", { email: "phasea.mgr@jkcompy.local", password: "Mgr-Test-Pass-1" })
  ).body.token;
});

after(() => server.close());

describe("Phase A Foundation: Dynamic RBAC, Audit Logs, S8 Server Data, Optimistic Locking & Cron", () => {
  it("supports custom roles CRUD, protects system roles, and enforces non-admin 403 on /api/rbac", async () => {
    assert.equal((await api.get("/rbac/roles", { token: techToken })).status, 403);
    assert.equal((await api.get("/rbac/audit-logs", { token: managerToken })).status, 403);

    const created = await api.post(
      "/rbac/roles",
      { name: "Workshop Coordinator", description: "Handles school workshops" },
      { token: adminToken }
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.isSystem, false);

    // System role (id 1 = super_admin) cannot be deleted
    const delSys = await api.del("/rbac/roles/1", { token: adminToken });
    assert.equal(delSys.status, 400);

    // Matrix update for custom role
    const matRes = await api.put(
      `/rbac/matrix/${created.body.id}`,
      { permissions: [{ moduleKey: "customers", action: "view", scope: "company" }] },
      { token: adminToken }
    );
    assert.equal(matRes.status, 200);

    // Custom role can be deleted cleanly
    assert.equal((await api.del(`/rbac/roles/${created.body.id}`, { token: adminToken })).status, 204);
  });

  it("enforces RBAC precedence (explicit user deny overrides role allow, explicit allow grants) and records access_denied audit logs", async () => {
    const rbacUsers = await api.get("/rbac/users", { token: adminToken });
    const targetTech = rbacUsers.body.users.find((u) => u.email === "phasea.tech@jkcompy.local");
    assert.ok(targetTech);

    // Default technician cannot access payments
    const deniedBefore = await api.get("/payments", { token: techToken });
    assert.equal(deniedBefore.status, 403);

    // Grant explicit allow on payments:view and explicit deny on customers:view (which technician role allows by default)
    const setPerms = await api.put(
      `/rbac/users/${targetTech.id}/permissions`,
      {
        roleIds: [],
        overrides: [
          { moduleKey: "payments", action: "view", effect: "allow", scope: "company", reason: "Verify receipts" },
          { moduleKey: "customers", action: "view", effect: "deny", scope: "company", reason: "Restricted CRM" }
        ]
      },
      { token: adminToken }
    );
    assert.equal(setPerms.status, 200);

    assert.equal((await api.get("/payments", { token: techToken })).status, 200);
    assert.equal((await api.get("/customers", { token: techToken })).status, 403);

    const meRes = await api.get("/auth/me", { token: techToken });
    assert.equal(meRes.status, 200);
    assert.ok(meRes.body.rbac.permissions.payments?.view);
    assert.equal(meRes.body.rbac.permissions.customers?.view, undefined);

    // Audit log recorded access_denied events
    const audits = await api.get("/rbac/audit-logs?action=access_denied", { token: adminToken });
    assert.equal(audits.status, 200);
    assert.ok(audits.body.some((l) => l.actorEmail === "phasea.tech@jkcompy.local" && l.action === "access_denied"));

    // Restore clean overrides for tech
    await api.put(`/rbac/users/${targetTech.id}/permissions`, { roleIds: [5], overrides: [] }, { token: adminToken });
  });

  it("blocks access when a module is disabled for a company while keeping Super Admin access & records intact", async () => {
    const disableRes = await api.put(
      "/rbac/modules/1/customers",
      { enabled: false },
      { token: adminToken }
    );
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.body.enabled, false);

    // Non-super-admin in company 1 is blocked even though role normally allows customers:view
    const blocked = await api.get("/customers?companyId=1", { token: techToken });
    assert.equal(blocked.status, 403);

    // Super admin still has access and data is intact
    assert.equal((await api.get("/customers?companyId=1", { token: adminToken })).status, 200);

    // Re-enable module
    await api.put("/rbac/modules/1/customers", { enabled: true }, { token: adminToken });
    assert.equal((await api.get("/customers?companyId=1", { token: techToken })).status, 200);
  });

  it("immediately revokes sessions on user deactivation and refuses disabling the last active admin", async () => {
    const rbacUsers = await api.get("/rbac/users", { token: adminToken });
    const owner = rbacUsers.body.users.find((u) => u.email === "owner@jkcompy.local");
    const tech = rbacUsers.body.users.find((u) => u.email === "phasea.tech@jkcompy.local");

    // Cannot deactivate last active admin
    const blockOwner = await api.call("PATCH", `/rbac/users/${owner.id}/status`, {
      body: { disabled: true },
      token: adminToken
    });
    assert.equal(blockOwner.status, 400);

    // Deactivating tech revokes their existing JWT immediately
    const deact = await api.call("PATCH", `/rbac/users/${tech.id}/status`, {
      body: { disabled: true },
      token: adminToken
    });
    assert.equal(deact.status, 200);
    assert.equal((await api.get("/auth/me", { token: techToken })).status, 401);

    // Re-activate tech and obtain a fresh login token after revocation
    const react = await api.call("PATCH", `/rbac/users/${tech.id}/status`, {
      body: { disabled: false },
      token: adminToken
    });
    assert.equal(react.status, 200);
    const reLogin = await api.post("/auth/login", {
      email: "phasea.tech@jkcompy.local",
      password: "Tech-Test-Pass-1"
    });
    assert.equal(reLogin.status, 200);
    techToken = reLogin.body.token;
  });

  it("handles S8 server Customers CRUD, optimistic concurrency 409 conflict, cross-company isolation, and idempotent browser import", async () => {
    // Create customer in company 1
    const cRes = await api.post(
      "/customers",
      { companyId: 1, name: "MES Robotics Lab", phone: "+91 9000011111", customerType: "College" },
      { token: adminToken }
    );
    assert.equal(cRes.status, 201);
    assert.equal(cRes.body.version, 1);

    // Update with current version succeeds and bumps version to 2
    const u1 = await api.put(
      `/customers/${cRes.body.id}`,
      { notes: "Updated contact", version: 1 },
      { token: adminToken }
    );
    assert.equal(u1.status, 200);
    assert.equal(u1.body.version, 2);

    // Stale version fails with 409 Conflict
    const uStale = await api.put(
      `/customers/${cRes.body.id}`,
      { notes: "Stale overwrite", version: 1 },
      { token: adminToken }
    );
    assert.equal(uStale.status, 409);

    // Company 2 manager cannot edit Company 1 customer
    const crossCo = await api.put(
      `/customers/${cRes.body.id}`,
      { notes: "Cross company attempt" },
      { token: managerToken, headers: { "x-company-id": "1" } }
    );
    assert.equal(crossCo.status, 404);

    // Idempotent browser import skips duplicates on repeat run
    const batch = {
      companyId: 1,
      customers: [
        { id: "LOCAL-1", name: "MES Robotics Lab", phone: "+91 9000011111" }, // duplicate
        { id: "LOCAL-2", name: "Kottakkal School", phone: "+91 9000022222" }
      ]
    };
    const imp1 = await api.post("/customers/import-browser", batch, { token: adminToken });
    assert.equal(imp1.status, 200);
    assert.equal(imp1.body.importedCount, 1);
    assert.equal(imp1.body.skippedCount, 1);

    const imp2 = await api.post("/customers/import-browser", batch, { token: adminToken });
    assert.equal(imp2.status, 200);
    assert.equal(imp2.body.importedCount, 0);
    assert.equal(imp2.body.skippedCount, 2);

    // Payments, Stock Movements, Accounting Ledger CRUD + idempotent browser imports
    const pCreate = await api.post(
      "/payments",
      { companyId: 1, customerName: "Kottakkal School", invoiceRef: "2026050", amount: 1500, paymentMethod: "UPI" },
      { token: adminToken }
    );
    assert.equal(pCreate.status, 201);

    const pImp1 = await api.post(
      "/payments/import-browser",
      { companyId: 1, payments: [{ id: "LP-1", customerName: "Client X", invoiceRef: "INV-X", paymentDate: "2026-12-01", amount: 900 }] },
      { token: adminToken }
    );
    assert.equal(pImp1.body.importedCount, 1);
    const pImp2 = await api.post(
      "/payments/import-browser",
      { companyId: 1, payments: [{ id: "LP-1", customerName: "Client X", invoiceRef: "INV-X", paymentDate: "2026-12-01", amount: 900 }] },
      { token: adminToken }
    );
    assert.equal(pImp2.body.importedCount, 0);

    const mImp1 = await api.post(
      "/stock-movements/import-browser",
      { companyId: 1, movements: [{ id: "SM-1", itemName: "ESP32", movementType: "in", quantityDelta: 10, timestamp: "2026-12-01T10:00:00" }] },
      { token: adminToken }
    );
    assert.equal(mImp1.body.importedCount, 1);
    const mImp2 = await api.post(
      "/stock-movements/import-browser",
      { companyId: 1, movements: [{ id: "SM-1", itemName: "ESP32", movementType: "in", quantityDelta: 10, timestamp: "2026-12-01T10:00:00" }] },
      { token: adminToken }
    );
    assert.equal(mImp2.body.importedCount, 0);

    const lImp1 = await api.post(
      "/accounting-ledger/import-browser",
      { companyId: 1, entries: [{ id: "AL-1", entryDate: "2026-12-01", reference: "RCT-1", description: "Received UPI", debit: 900 }] },
      { token: adminToken }
    );
    assert.equal(lImp1.body.importedCount, 1);
    const lImp2 = await api.post(
      "/accounting-ledger/import-browser",
      { companyId: 1, entries: [{ id: "AL-1", entryDate: "2026-12-01", reference: "RCT-1", description: "Received UPI", debit: 900 }] },
      { token: adminToken }
    );
    assert.equal(lImp2.body.importedCount, 0);

    // Soft-delete customer sends to recycle bin
    assert.equal((await api.del(`/customers/${cRes.body.id}`, { token: adminToken })).status, 204);
  });

  it("persists systemSettings retention, records verified backup history, and protects /cron/purge-recycle-bin", async () => {
    const setRes = await api.put(
      "/rbac/settings",
      { recycleBinRetentionDays: 21, currency: "INR" },
      { token: adminToken }
    );
    assert.equal(setRes.status, 200);
    assert.equal(setRes.body.recycleBinRetentionDays, 21);

    // Export records verified entry in backupHistory
    const expRes = await api.get("/admin/export", { token: adminToken });
    assert.equal(expRes.status, 200);
    const histRes = await api.get("/rbac/backup-history", { token: adminToken });
    assert.equal(histRes.status, 200);
    assert.ok(histRes.body.length >= 1);
    assert.equal(histRes.body[0].status, "verified");
    assert.ok(histRes.body[0].checksumSha256);

    // Cron purge refuses unauthenticated and manager callers
    assert.equal((await api.post("/cron/purge-recycle-bin", {})).status, 401);
    assert.equal((await api.post("/cron/purge-recycle-bin", {}, { token: managerToken })).status, 403);

    // Admin trigger works and returns configured retentionDays
    const adminPurge = await api.post("/cron/purge-recycle-bin", {}, { token: adminToken });
    assert.equal(adminPurge.status, 200);
    assert.equal(adminPurge.body.retentionDays, 21);

    // Valid CRON_SECRET works
    process.env.CRON_SECRET = "test-cron-secret-value";
    try {
      const cronRes = await api.post("/cron/purge-recycle-bin", {}, { token: "test-cron-secret-value" });
      assert.equal(cronRes.status, 200);
      assert.equal(cronRes.body.retentionDays, 21);
    } finally {
      delete process.env.CRON_SECRET;
    }
  });

  it("enforces strict Admin-controlled RBAC across modules (zero-access, manager deny, employee allow, RFID admin-only)", async () => {
    const rbacUsers = await api.get("/rbac/users", { token: adminToken });
    const mgrEntry = rbacUsers.body.users.find((u) => u.email === "phasea.mgr@jkcompy.local");
    const techEntry = rbacUsers.body.users.find((u) => u.email === "phasea.tech@jkcompy.local");
    assert.ok(mgrEntry && techEntry);
    assert.ok(mgrEntry.effectiveRoleIds.includes(3));

    // 1. RFID configuration, assignment & simulator are strictly Admin-only (blocked even for Managers)
    assert.equal((await api.get("/staff-tracking/rfid/config", { token: managerToken })).status, 403);
    assert.equal(
      (await api.post("/staff-tracking/rfid/simulate", { cardUid: "AABBCCDD" }, { token: managerToken })).status,
      403
    );

    // 2. Clearing all roles on Manager strips access completely (no legacy fallback!)
    const stripMgr = await api.put(
      `/rbac/users/${mgrEntry.id}/permissions`,
      { roleIds: [], overrides: [] },
      { token: adminToken }
    );
    assert.equal(stripMgr.status, 200);
    assert.equal((await api.get("/inventory", { token: managerToken })).status, 403);
    assert.equal((await api.get("/billing", { token: managerToken })).status, 403);
    assert.equal((await api.get("/finance", { token: managerToken })).status, 403);
    assert.equal((await api.get("/loans", { token: managerToken })).status, 403);

    // 3. Restoring Manager role + explicit Deny on billing/accounting blocks only those modules
    await api.put(
      `/rbac/users/${mgrEntry.id}/permissions`,
      {
        roleIds: [3],
        overrides: [
          { moduleKey: "billing", action: "view", effect: "deny", scope: "company" },
          { moduleKey: "accounting", action: "view", effect: "deny", scope: "company" }
        ]
      },
      { token: adminToken }
    );
    assert.equal((await api.get("/inventory", { token: managerToken })).status, 200);
    assert.equal((await api.get("/billing", { token: managerToken })).status, 403);
    assert.equal((await api.get("/finance", { token: managerToken })).status, 403);

    // 4. Ordinary Technician blocked from billing by default -> Admin grants billing -> Technician can view & create -> Admin removes grant -> blocked again
    assert.equal((await api.get("/billing", { token: techToken })).status, 403);

    await api.put(
      `/rbac/users/${techEntry.id}/permissions`,
      {
        roleIds: [5],
        overrides: [
          { moduleKey: "billing", action: "view", effect: "allow", scope: "company" },
          { moduleKey: "billing", action: "create", effect: "allow", scope: "company" }
        ]
      },
      { token: adminToken }
    );
    assert.equal((await api.get("/billing", { token: techToken })).status, 200);
    const techInvoice = await api.post(
      "/billing",
      {
        companyId: 1,
        customerName: "RBAC Allowed Customer",
        status: "Draft",
        lineItems: [{ description: "Kit", qty: 1, price: 500 }]
      },
      { token: techToken }
    );
    assert.equal(techInvoice.status, 201);

    // Remove override -> immediately blocked again
    await api.put(
      `/rbac/users/${techEntry.id}/permissions`,
      { roleIds: [5], overrides: [] },
      { token: adminToken }
    );
    assert.equal((await api.get("/billing", { token: techToken })).status, 403);

    // 5. RFID module is Admin-only by default, but Admin can optionally delegate via RBAC later and revoke it back
    await api.put(
      `/rbac/users/${mgrEntry.id}/permissions`,
      {
        roleIds: [3],
        overrides: [{ moduleKey: "rfid", action: "view", effect: "allow", scope: "company" }]
      },
      { token: adminToken }
    );
    assert.equal((await api.get("/staff-tracking/rfid/config", { token: managerToken })).status, 200);
    assert.equal(
      (await api.post("/staff-tracking/rfid/simulate", { cardUid: "AABBCCDD" }, { token: managerToken })).status,
      403
    );

    await api.put(
      `/rbac/users/${mgrEntry.id}/permissions`,
      { roleIds: [3], overrides: [] },
      { token: adminToken }
    );
    assert.equal((await api.get("/staff-tracking/rfid/config", { token: managerToken })).status, 403);
  });
});
