export const ERP_MODULES = [
  { key: "overview", name: "Overview Dashboard", category: "core", isSystem: false, sortOrder: 10 },
  { key: "inventory", name: "Components & Inventory", category: "operations", isSystem: false, sortOrder: 20 },
  { key: "accounting", name: "Accounting & Finance", category: "finance", isSystem: false, sortOrder: 30 },
  { key: "billing", name: "Billing & Invoices", category: "finance", isSystem: false, sortOrder: 40 },
  { key: "customers", name: "Customers (CRM)", category: "crm", isSystem: false, sortOrder: 45 },
  { key: "payments", name: "Payments & Receipts", category: "finance", isSystem: false, sortOrder: 48 },
  { key: "projects", name: "Project Vault", category: "operations", isSystem: false, sortOrder: 50 },
  { key: "notes", name: "Idea Lab", category: "operations", isSystem: false, sortOrder: 60 },
  { key: "team", name: "Team & Users", category: "hr", isSystem: false, sortOrder: 70 },
  { key: "staffTracking", name: "Staff Tracking", category: "hr", isSystem: false, sortOrder: 80 },
  { key: "rfid", name: "RFID & Scanner Control", category: "hr", isSystem: false, sortOrder: 85 },
  { key: "salary", name: "Salary & Payroll", category: "hr", isSystem: false, sortOrder: 90 },
  { key: "tasks", name: "Tasks & Checklists", category: "operations", isSystem: false, sortOrder: 100 },
  { key: "revenue", name: "Revenue Analytics", category: "finance", isSystem: false, sortOrder: 110 },
  { key: "investment", name: "Investments", category: "finance", isSystem: false, sortOrder: 120 },
  { key: "printOrders", name: "3D Orders", category: "operations", isSystem: false, sortOrder: 130 },
  { key: "companies", name: "Companies", category: "admin", isSystem: true, sortOrder: 140 },
  { key: "recycleBin", name: "Recycle Bin", category: "admin", isSystem: false, sortOrder: 150 },
  { key: "settings", name: "Settings & RBAC", category: "admin", isSystem: true, sortOrder: 160 },
  { key: "quotations", name: "Quotations & Proposals", category: "crm", isSystem: false, sortOrder: 170 },
  { key: "products", name: "Product Catalogue", category: "operations", isSystem: false, sortOrder: 180 },
  { key: "purchases", name: "Purchase Orders", category: "operations", isSystem: false, sortOrder: 190 },
  { key: "manufacturing", name: "BOM & Manufacturing", category: "operations", isSystem: false, sortOrder: 200 },
  { key: "workshops", name: "Workshops", category: "education", isSystem: false, sortOrder: 210 },
  { key: "courses", name: "Courses & Students", category: "education", isSystem: false, sortOrder: 220 },
  { key: "serviceTickets", name: "Service & Support", category: "support", isSystem: false, sortOrder: 230 }
];

export const PERMISSION_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "export",
  "print",
  "assign",
  "manage_settings"
];

export const VALID_MODULE_KEYS = new Set(ERP_MODULES.map((m) => m.key));
export const VALID_ACTIONS = new Set(PERMISSION_ACTIONS);

const SCOPE_RANK = {
  assigned: 1,
  own: 2,
  department: 3,
  company: 4,
  all: 5
};

const SYSTEM_ROLES = [
  { id: 1, code: "super_admin", name: "Super Admin", description: "Full system & multi-company control", isSystem: true, isActive: true },
  { id: 2, code: "admin", name: "Admin", description: "Company administrator", isSystem: true, isActive: true },
  { id: 3, code: "manager", name: "Manager", description: "Operations, staff, and billing management", isSystem: true, isActive: true },
  { id: 4, code: "accountant", name: "Accountant", description: "Accounting, billing, payments, salary, and print orders", isSystem: true, isActive: true },
  { id: 5, code: "technician", name: "Technician / Staff", description: "Projects, inventory requests, tasks, and tracking", isSystem: true, isActive: true },
  { id: 6, code: "trainer", name: "Trainer", description: "Workshops, courses, projects, and tasks", isSystem: true, isActive: true },
  { id: 7, code: "investor", name: "Investor", description: "Overview, revenue, and investment read-only access", isSystem: true, isActive: true },
  { id: 8, code: "viewer", name: "Viewer", description: "Read-only basic access", isSystem: true, isActive: true }
];

function buildDefaultRolePermissions() {
  const grants = [];
  const add = (roleId, moduleKey, actions, scope = "company") => {
    for (const action of actions) {
      grants.push({ roleId, moduleKey, action, scope });
    }
  };

  // Super Admin (1) & Admin (2)
  for (const roleId of [1, 2]) {
    for (const mod of ERP_MODULES) {
      add(roleId, mod.key, PERMISSION_ACTIONS, roleId === 1 ? "all" : "company");
    }
  }

  // Manager (3)
  for (const modKey of ["overview", "inventory", "accounting", "billing", "customers", "payments", "projects", "notes", "team", "staffTracking", "salary", "tasks", "revenue", "printOrders", "quotations", "products", "purchases", "manufacturing", "workshops", "courses", "serviceTickets"]) {
    add(3, modKey, ["view", "create", "edit", "delete", "approve", "export", "print", "assign"], "company");
  }
  add(3, "investment", ["view", "create", "edit", "delete"], "company");

  // Accountant (4)
  for (const modKey of ["overview", "accounting", "billing", "customers", "payments", "revenue", "printOrders"]) {
    add(4, modKey, ["view", "create", "edit", "export", "print"], "company");
  }
  add(4, "investment", ["view", "create", "edit"], "company");
  add(4, "companies", ["view"], "company");
  add(4, "salary", ["view", "create", "edit", "approve", "export", "print"], "company");
  add(4, "inventory", ["view", "export"], "company");
  add(4, "team", ["view"], "company");
  add(4, "staffTracking", ["view", "create"], "own");
  add(4, "tasks", ["view", "edit"], "assigned");

  // Technician / Staff (5) & Trainer (6)
  for (const roleId of [5, 6]) {
    add(roleId, "overview", ["view"], "company");
    add(roleId, "inventory", ["view", "create", "edit"], "company");
    add(roleId, "customers", ["view", "create", "edit"], "company");
    add(roleId, "projects", ["view", "create", "edit"], "company");
    add(roleId, "notes", ["view", "create", "edit"], "company");
    add(roleId, "staffTracking", ["view", "create"], "own");
    add(roleId, "tasks", ["view", "edit"], "assigned");
    add(roleId, "printOrders", ["view", "create", "edit", "print"], "company");
    add(roleId, "workshops", ["view", "edit"], roleId === 6 ? "assigned" : "company");
    add(roleId, "courses", ["view", "edit"], roleId === 6 ? "assigned" : "company");
    add(roleId, "serviceTickets", ["view", "create", "edit"], "company");
  }

  // Investor (7)
  for (const modKey of ["overview", "revenue", "investment", "companies", "accounting"]) {
    add(7, modKey, ["view"], "company");
  }

  // Viewer (8)
  for (const modKey of ["overview", "inventory", "projects", "notes", "customers"]) {
    add(8, modKey, ["view"], "company");
  }

  return grants;
}

export function seedDefaultRbac(db) {
  if (!db) return;
  if (!Array.isArray(db.roles) || db.roles.length === 0) {
    db.roles = SYSTEM_ROLES.map((r) => ({ ...r }));
  }
  if (!Array.isArray(db.rolePermissions) || db.rolePermissions.length === 0) {
    db.rolePermissions = buildDefaultRolePermissions();
    if (!db.systemSettings) db.systemSettings = {};
    db.systemSettings.rbacSeedVersion = 2;
  } else if (Number(db.systemSettings?.rbacSeedVersion || 1) < 2) {
    // One-time upgrade backfill for newly added modules/grants (never re-adds after admin edits)
    for (const roleId of [1, 2]) {
      for (const action of PERMISSION_ACTIONS) {
        if (!db.rolePermissions.some((rp) => Number(rp.roleId) === roleId && rp.moduleKey === "rfid" && rp.action === action)) {
          db.rolePermissions.push({ roleId, moduleKey: "rfid", action, scope: roleId === 1 ? "all" : "company" });
        }
      }
    }
    for (const action of ["view", "create", "edit"]) {
      if (!db.rolePermissions.some((rp) => Number(rp.roleId) === 4 && rp.moduleKey === "investment" && rp.action === action)) {
        db.rolePermissions.push({ roleId: 4, moduleKey: "investment", action, scope: "company" });
      }
    }
    if (!db.systemSettings) db.systemSettings = {};
    db.systemSettings.rbacSeedVersion = 2;
  }
  if (!Array.isArray(db.userRoles)) {
    db.userRoles = [];
  }
  if (!Array.isArray(db.userPermissionOverrides)) {
    db.userPermissionOverrides = [];
  }
  if (!Array.isArray(db.companyModules)) {
    db.companyModules = [];
  }
}

function isUserDeletedInStaff(db, user) {
  const email = String(user?.email || "").trim().toLowerCase();
  return (db?.staff || []).some(
    (s) => s.isDeleted === true && String(s.email || "").trim().toLowerCase() === email
  );
}

export function isModuleEnabledForCompany(db, companyId, moduleKey) {
  if (!companyId || !Array.isArray(db?.companyModules)) {
    return true;
  }
  const entry = db.companyModules.find(
    (m) => Number(m.companyId) === Number(companyId) && m.moduleKey === moduleKey
  );
  return entry ? entry.enabled !== false : true;
}

export function resolveUserActiveRoles(db, user) {
  const roles = Array.isArray(db?.roles) && db.roles.length ? db.roles : SYSTEM_ROLES;
  const assignedIds = (db?.userRoles || [])
    .filter((ur) => Number(ur.userId) === Number(user.id))
    .map((ur) => Number(ur.roleId));

  // Once an admin explicitly configures roles for a user (including clearing all roles to []),
  // never fall back to legacy user.role — zero assigned roles means zero role access.
  if (user?.hasExplicitRoles === true) {
    return roles.filter((r) => assignedIds.includes(Number(r.id)) && r.isActive !== false);
  }

  if (assignedIds.length > 0) {
    return roles.filter((r) => assignedIds.includes(Number(r.id)) && r.isActive !== false);
  }

  // Day-1 backward-compatible fallback from legacy role / staffCategory
  const roleStr = String(user?.role || "").trim().toLowerCase();
  const catStr = String(user?.staffCategory || "").trim().toLowerCase();
  let code = "technician";
  if (roleStr === "admin" || user?.isSuperAdmin) code = "super_admin";
  else if (catStr === "accountant" || catStr === "account staff") code = "accountant";
  else if (roleStr === "manager") code = "manager";
  else if (roleStr === "investor") code = "investor";
  else if (roleStr === "trainer" || catStr === "trainer") code = "trainer";
  else if (roleStr === "viewer") code = "viewer";

  const match = roles.find((r) => r.code === code && r.isActive !== false);
  return match ? [match] : [];
}

/**
 * Single backend authorization check with strict precedence:
 * Disabled/deleted > Module disabled > Super Admin > Explicit user deny > Explicit user allow > Role union > Default deny.
 */
export function can(db, user, moduleKey, action, { companyId = null } = {}) {
  if (!user || user.disabled === true || user.approvalStatus !== "approved" || isUserDeletedInStaff(db, user)) {
    return { allowed: false, scope: null, reason: "account_disabled" };
  }

  const isSuper = user.isSuperAdmin === true || user.role === "admin";
  const targetCompanyId = companyId ?? user.companyId ?? null;

  if (!isSuper && targetCompanyId && !isModuleEnabledForCompany(db, targetCompanyId, moduleKey)) {
    return { allowed: false, scope: null, reason: "module_disabled" };
  }

  if (isSuper) {
    return { allowed: true, scope: "all", reason: "super_admin" };
  }

  const overrides = (db?.userPermissionOverrides || []).filter(
    (o) => Number(o.userId) === Number(user.id) && o.moduleKey === moduleKey && o.action === action
  );
  const denyOverride = overrides.find((o) => o.effect === "deny");
  if (denyOverride) {
    return { allowed: false, scope: null, reason: "user_deny_override" };
  }

  const allowOverride = overrides.find((o) => o.effect === "allow");
  if (allowOverride) {
    return { allowed: true, scope: allowOverride.scope || "company", reason: "user_allow_override" };
  }

  const activeRoles = resolveUserActiveRoles(db, user);
  const roleIds = new Set(activeRoles.map((r) => Number(r.id)));
  const rolePerms = (db?.rolePermissions || []).filter(
    (rp) => roleIds.has(Number(rp.roleId)) && rp.moduleKey === moduleKey && rp.action === action
  );

  if (rolePerms.length > 0) {
    let bestScope = "assigned";
    for (const perm of rolePerms) {
      const s = perm.scope || "company";
      if ((SCOPE_RANK[s] || 0) >= (SCOPE_RANK[bestScope] || 0)) {
        bestScope = s;
      }
    }
    return { allowed: true, scope: bestScope, reason: "role_grant" };
  }

  return { allowed: false, scope: null, reason: "default_deny" };
}

export function getEffectivePermissions(db, user, companyId = null) {
  const isSuperAdmin = Boolean(user && (user.isSuperAdmin === true || user.role === "admin"));
  const targetCompanyId = companyId ?? user?.companyId ?? null;
  const permissions = {};
  const enabledModules = [];

  for (const mod of ERP_MODULES) {
    const enabled = isModuleEnabledForCompany(db, targetCompanyId, mod.key);
    if (enabled || (isSuperAdmin && mod.key === "settings")) {
      enabledModules.push(mod.key);
    }
    const modPerms = {};
    for (const action of PERMISSION_ACTIONS) {
      const decision = can(db, user, mod.key, action, { companyId: targetCompanyId });
      if (decision.allowed) {
        modPerms[action] = decision.scope || "company";
      }
    }
    if (Object.keys(modPerms).length > 0) {
      permissions[mod.key] = modPerms;
    }
  }

  return {
    isSuperAdmin,
    modules: ERP_MODULES,
    enabledModules,
    permissions
  };
}
