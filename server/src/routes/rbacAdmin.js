import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { nextId, readDb, writeDb } from "../data/store.js";
import {
  ERP_MODULES,
  PERMISSION_ACTIONS,
  VALID_ACTIONS,
  VALID_MODULE_KEYS,
  resolveUserActiveRoles
} from "../security/permissions.js";
import { recordAudit } from "../services/auditLog.js";

export const rbacAdminRouter = Router();

rbacAdminRouter.use(authorize("admin"));

function requireStoredSuperAdmin(req, res, next) {
  if (req.user?.role !== "admin" && req.user?.isSuperAdmin !== true) {
    return res.status(403).json({ message: "Only an administrator can manage RBAC settings." });
  }
  next();
}

rbacAdminRouter.use(requireStoredSuperAdmin);

rbacAdminRouter.get("/modules", (_req, res) => {
  const db = readDb();
  res.json({
    modules: ERP_MODULES,
    companies: (db.companies || []).filter((c) => c.isActive !== false),
    companyModules: db.companyModules || []
  });
});

rbacAdminRouter.put("/modules/:companyId/:moduleKey", (req, res) => {
  const db = readDb();
  const companyId = Number(req.params.companyId);
  const moduleKey = String(req.params.moduleKey || "").trim();

  if (!VALID_MODULE_KEYS.has(moduleKey)) {
    return res.status(400).json({ message: `Unknown module key "${moduleKey}".` });
  }
  const company = (db.companies || []).find((c) => Number(c.id) === companyId);
  if (!company) {
    return res.status(404).json({ message: "Company not found." });
  }
  if (moduleKey === "settings") {
    return res.status(400).json({ message: "The Settings module cannot be disabled." });
  }

  const enabled = Boolean(req.body?.enabled);
  if (!Array.isArray(db.companyModules)) db.companyModules = [];
  const existingIdx = db.companyModules.findIndex(
    (entry) => Number(entry.companyId) === companyId && entry.moduleKey === moduleKey
  );
  const before = existingIdx !== -1 ? { ...db.companyModules[existingIdx] } : { companyId, moduleKey, enabled: true };
  const updated = {
    companyId,
    moduleKey,
    enabled,
    updatedAt: new Date().toISOString(),
    updatedBy: req.user?.id || null
  };

  if (existingIdx !== -1) {
    db.companyModules[existingIdx] = updated;
  } else {
    db.companyModules.push(updated);
  }

  recordAudit(db, {
    req,
    companyId,
    moduleKey: "settings",
    action: "edit",
    recordType: "company_module",
    recordId: `${companyId}:${moduleKey}`,
    summary: `${enabled ? "Enabled" : "Disabled"} module ${moduleKey} for ${company.name}`,
    beforeData: before,
    afterData: updated
  });

  writeDb(db);
  res.json(updated);
});

rbacAdminRouter.get("/roles", (_req, res) => {
  const db = readDb();
  res.json(db.roles || []);
});

rbacAdminRouter.post("/roles", (req, res) => {
  const db = readDb();
  const name = String(req.body?.name || "").trim();
  if (!name) {
    return res.status(400).json({ message: "Role name is required." });
  }
  const code = String(req.body?.code || name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!code) {
    return res.status(400).json({ message: "Valid role code is required." });
  }
  if ((db.roles || []).some((r) => r.code === code || String(r.name).toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ message: `Role "${name}" already exists.` });
  }

  const role = {
    id: nextId(db.roles || []),
    code,
    name,
    description: String(req.body?.description || "").trim(),
    isSystem: false,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.roles.push(role);
  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "create",
    recordType: "role",
    recordId: role.id,
    summary: `Created role ${role.name}`,
    afterData: role
  });
  writeDb(db);
  res.status(201).json(role);
});

rbacAdminRouter.put("/roles/:id", (req, res) => {
  const db = readDb();
  const role = (db.roles || []).find((r) => Number(r.id) === Number(req.params.id));
  if (!role) {
    return res.status(404).json({ message: "Role not found." });
  }

  const before = { ...role };
  if (req.body?.name !== undefined) {
    const nextName = String(req.body.name || "").trim();
    if (!nextName) return res.status(400).json({ message: "Role name cannot be empty." });
    role.name = nextName;
  }
  if (req.body?.description !== undefined) {
    role.description = String(req.body.description || "").trim();
  }
  if (req.body?.isActive !== undefined && !role.isSystem) {
    role.isActive = Boolean(req.body.isActive);
  }
  role.updatedAt = new Date().toISOString();

  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "edit",
    recordType: "role",
    recordId: role.id,
    summary: `Updated role ${role.name}`,
    beforeData: before,
    afterData: role
  });
  writeDb(db);
  res.json(role);
});

rbacAdminRouter.delete("/roles/:id", (req, res) => {
  const db = readDb();
  const id = Number(req.params.id);
  const role = (db.roles || []).find((r) => Number(r.id) === id);
  if (!role) {
    return res.status(404).json({ message: "Role not found." });
  }
  if (role.isSystem) {
    return res.status(400).json({ message: `System role "${role.name}" cannot be deleted.` });
  }

  db.roles = (db.roles || []).filter((r) => Number(r.id) !== id);
  db.rolePermissions = (db.rolePermissions || []).filter((rp) => Number(rp.roleId) !== id);
  db.userRoles = (db.userRoles || []).filter((ur) => Number(ur.roleId) !== id);

  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "delete",
    recordType: "role",
    recordId: id,
    summary: `Deleted custom role ${role.name}`,
    beforeData: role
  });
  writeDb(db);
  res.status(204).send();
});

rbacAdminRouter.get("/matrix", (_req, res) => {
  const db = readDb();
  res.json({
    modules: ERP_MODULES,
    actions: PERMISSION_ACTIONS,
    roles: db.roles || [],
    rolePermissions: db.rolePermissions || []
  });
});

rbacAdminRouter.put("/matrix/:roleId", (req, res) => {
  const db = readDb();
  const roleId = Number(req.params.roleId);
  const role = (db.roles || []).find((r) => Number(r.id) === roleId);
  if (!role) {
    return res.status(404).json({ message: "Role not found." });
  }

  const permissionsInput = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
  if (!permissionsInput) {
    return res.status(400).json({ message: "Expected permissions array." });
  }

  const validScopes = new Set(["all", "company", "department", "own", "assigned"]);
  const nextGrants = [];
  const seen = new Set();

  for (const item of permissionsInput) {
    const moduleKey = String(item?.moduleKey || "").trim();
    const action = String(item?.action || "").trim();
    const scope = validScopes.has(item?.scope) ? item.scope : "company";
    if (!VALID_MODULE_KEYS.has(moduleKey) || !VALID_ACTIONS.has(action)) {
      return res.status(400).json({ message: `Invalid permission entry (${moduleKey}:${action}).` });
    }
    const dedupeKey = `${moduleKey}:${action}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      nextGrants.push({ roleId, moduleKey, action, scope });
    }
  }

  const previous = (db.rolePermissions || []).filter((rp) => Number(rp.roleId) === roleId);
  db.rolePermissions = [
    ...(db.rolePermissions || []).filter((rp) => Number(rp.roleId) !== roleId),
    ...nextGrants
  ];

  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "edit",
    recordType: "role_matrix",
    recordId: roleId,
    summary: `Updated permission matrix for role ${role.name} (${nextGrants.length} grants)`,
    beforeData: { count: previous.length },
    afterData: { count: nextGrants.length }
  });

  writeDb(db);
  res.json({ roleId, permissions: nextGrants });
});

rbacAdminRouter.get("/users", (_req, res) => {
  const db = readDb();
  const users = (db.users || []).map((u) => {
    const roleIds = (db.userRoles || [])
      .filter((ur) => Number(ur.userId) === Number(u.id))
      .map((ur) => Number(ur.roleId));
    const effectiveRoleIds = resolveUserActiveRoles(db, u).map((r) => Number(r.id));
    const overrides = (db.userPermissionOverrides || []).filter(
      (o) => Number(o.userId) === Number(u.id)
    );
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      staffCategory: u.staffCategory || "",
      companyId: u.companyId || null,
      companyName: u.companyName || "",
      approvalStatus: u.approvalStatus,
      disabled: u.disabled === true,
      isSuperAdmin: u.isSuperAdmin === true || u.role === "admin",
      hasExplicitRoles: Boolean(u.hasExplicitRoles),
      roleIds,
      effectiveRoleIds,
      overrides
    };
  });
  res.json({ users, roles: db.roles || [] });
});

rbacAdminRouter.put("/users/:userId/permissions", (req, res) => {
  const db = readDb();
  const userId = Number(req.params.userId);
  const target = (db.users || []).find((u) => Number(u.id) === userId);
  if (!target) {
    return res.status(404).json({ message: "User not found." });
  }

  const validRoleIds = new Set((db.roles || []).map((r) => Number(r.id)));
  const roleIdsInput = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];
  const nextUserRoles = [];
  for (const rid of roleIdsInput) {
    const numId = Number(rid);
    if (!validRoleIds.has(numId)) {
      return res.status(400).json({ message: `Unknown roleId ${rid}.` });
    }
    if (!nextUserRoles.some((ur) => ur.roleId === numId)) {
      nextUserRoles.push({ userId, roleId: numId });
    }
  }

  const overridesInput = Array.isArray(req.body?.overrides) ? req.body.overrides : [];
  const validScopes = new Set(["all", "company", "department", "own", "assigned"]);
  const nextOverrides = [];
  for (const o of overridesInput) {
    const moduleKey = String(o?.moduleKey || "").trim();
    const action = String(o?.action || "").trim();
    const effect = o?.effect === "deny" ? "deny" : o?.effect === "allow" ? "allow" : "";
    if (!VALID_MODULE_KEYS.has(moduleKey) || !VALID_ACTIONS.has(action) || !effect) {
      return res.status(400).json({ message: "Invalid user permission override entry." });
    }
    nextOverrides.push({
      userId,
      moduleKey,
      action,
      effect,
      scope: validScopes.has(o?.scope) ? o.scope : "company",
      reason: String(o?.reason || "").trim(),
      updatedAt: new Date().toISOString()
    });
  }

  db.userRoles = [
    ...(db.userRoles || []).filter((ur) => Number(ur.userId) !== userId),
    ...nextUserRoles
  ];
  db.userPermissionOverrides = [
    ...(db.userPermissionOverrides || []).filter((o) => Number(o.userId) !== userId),
    ...nextOverrides
  ];
  target.hasExplicitRoles = true;

  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "edit",
    recordType: "user_permissions",
    recordId: userId,
    summary: `Updated roles & overrides for ${target.email}`,
    afterData: { roleIds: nextUserRoles.map((r) => r.roleId), overridesCount: nextOverrides.length }
  });

  writeDb(db);
  res.json({
    userId,
    roleIds: nextUserRoles.map((r) => r.roleId),
    overrides: nextOverrides
  });
});

rbacAdminRouter.patch("/users/:userId/status", (req, res) => {
  const db = readDb();
  const userId = Number(req.params.userId);
  const target = (db.users || []).find((u) => Number(u.id) === userId);
  if (!target) {
    return res.status(404).json({ message: "User not found." });
  }

  const nextDisabled = Boolean(req.body?.disabled);
  if (nextDisabled && target.role === "admin") {
    const activeAdmins = (db.users || []).filter(
      (u) => u.role === "admin" && u.approvalStatus === "approved" && u.disabled !== true && Number(u.id) !== userId
    );
    if (activeAdmins.length === 0) {
      return res.status(400).json({ message: "Cannot deactivate the last active admin account." });
    }
  }

  const beforeDisabled = target.disabled === true;
  target.disabled = nextDisabled;
  if (nextDisabled) {
    target.sessionsValidAfter = new Date().toISOString();
  }

  recordAudit(db, {
    req,
    moduleKey: "team",
    action: nextDisabled ? "deactivate" : "activate",
    recordType: "user",
    recordId: userId,
    summary: `${nextDisabled ? "Deactivated" : "Activated"} user ${target.email}`,
    beforeData: { disabled: beforeDisabled },
    afterData: { disabled: nextDisabled }
  });

  writeDb(db);
  res.json({ id: target.id, email: target.email, disabled: target.disabled });
});

rbacAdminRouter.get("/settings", (_req, res) => {
  const db = readDb();
  res.json(db.systemSettings || {});
});

rbacAdminRouter.put("/settings", (req, res) => {
  const db = readDb();
  const current = db.systemSettings || {};
  const retention = req.body?.recycleBinRetentionDays !== undefined
    ? Number(req.body.recycleBinRetentionDays)
    : Number(current.recycleBinRetentionDays || 10);

  if (!Number.isFinite(retention) || retention < 1 || retention > 365) {
    return res.status(400).json({ message: "Recycle bin retention days must be between 1 and 365." });
  }

  const updated = {
    ...current,
    recycleBinRetentionDays: Math.round(retention),
    currency: String(req.body?.currency ?? current.currency ?? "INR").trim() || "INR",
    dateFormat: String(req.body?.dateFormat ?? current.dateFormat ?? "DD/MM/YYYY").trim() || "DD/MM/YYYY",
    invoicePrefix: String(req.body?.invoicePrefix ?? current.invoicePrefix ?? "INV-").trim() || "INV-",
    quotationPrefix: String(req.body?.quotationPrefix ?? current.quotationPrefix ?? "QTN-").trim() || "QTN-",
    customerPrefix: String(req.body?.customerPrefix ?? current.customerPrefix ?? "CUST-").trim() || "CUST-",
    productPrefix: String(req.body?.productPrefix ?? current.productPrefix ?? "PRD-").trim() || "PRD-",
    timezone: String(req.body?.timezone ?? current.timezone ?? "Asia/Kolkata").trim() || "Asia/Kolkata",
    updatedAt: new Date().toISOString()
  };

  db.systemSettings = updated;
  recordAudit(db, {
    req,
    moduleKey: "settings",
    action: "manage_settings",
    recordType: "system_settings",
    recordId: "global",
    summary: `Updated global & retention settings (${updated.recycleBinRetentionDays} days retention)`,
    beforeData: current,
    afterData: updated
  });

  writeDb(db);
  res.json(updated);
});

rbacAdminRouter.get("/audit-logs", (req, res) => {
  const db = readDb();
  const moduleKey = String(req.query?.moduleKey || "").trim();
  const action = String(req.query?.action || "").trim();
  const companyId = req.query?.companyId && req.query.companyId !== "all" ? Number(req.query.companyId) : null;
  const limit = Math.min(Math.max(Number(req.query?.limit) || 100, 1), 500);

  let logs = Array.isArray(db.auditLogs) ? db.auditLogs : [];
  if (moduleKey) logs = logs.filter((l) => l.moduleKey === moduleKey);
  if (action) logs = logs.filter((l) => l.action === action);
  if (companyId) logs = logs.filter((l) => Number(l.companyId) === companyId);

  res.json(logs.slice(0, limit));
});

rbacAdminRouter.get("/backup-history", (_req, res) => {
  const db = readDb();
  res.json(Array.isArray(db.backupHistory) ? db.backupHistory : []);
});
