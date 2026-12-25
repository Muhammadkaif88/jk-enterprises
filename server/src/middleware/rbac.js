import { readDb, writeDb } from "../data/store.js";
import { verifySession } from "../security/session.js";
import { can } from "../security/permissions.js";
import { recordAudit } from "../services/auditLog.js";

export const roleLevels = {
  investor: 0.5,
  internship: 1,
  trainer: 1,
  "robotic-engineer": 1,
  technician: 1,
  "account-staff": 2,
  manager: 2,
  admin: 3
};

// The role the SERVER applies to a user. It comes from the user's own database record,
// never from anything the browser sends. (Mirrors the mapping the UI uses for display.)
export function effectiveRole(user) {
  if (!user) {
    return null;
  }
  const role = String(user.role || "").trim();
  if (role === "admin") {
    return "admin";
  }
  if (user.staffCategory === "Account Staff") {
    return "manager";
  }
  return roleLevels[role] ? role : "technician";
}

// A login is revoked when the account is flagged disabled, or when the linked staff profile
// has been moved to the recycle bin (the user record itself is only purged after retention).
export function isAccountDisabled(db, user) {
  if (user.disabled === true) {
    return true;
  }
  const email = String(user.email || "").trim().toLowerCase();
  return (db.staff || []).some(
    (member) => member.isDeleted === true && String(member.email || "").trim().toLowerCase() === email
  );
}

function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.header("Authorization") || "");
  return match ? match[1].trim() : "";
}

// Returns the authenticated user, or null. Throws only if the server itself is misconfigured.
export function authenticate(req) {
  if (req.authVerified) {
    return req.user || null;
  }

  const payload = verifySession(bearerToken(req));
  if (!payload) {
    return null;
  }

  const db = readDb();
  const user = (db.users || []).find((entry) => entry.id === payload.uid);
  if (!user || user.approvalStatus !== "approved" || isAccountDisabled(db, user)) {
    return null;
  }
  const issuedAtMs = Number(payload.iatMs || payload.iat * 1000);
  if (user.sessionsValidAfter && issuedAtMs < Date.parse(user.sessionsValidAfter)) {
    return null;
  }

  req.user = user;
  req.authVerified = true;
  return user;
}

const UNAUTHENTICATED = {
  message: "Your session is no longer valid. Please log in again."
};

// Gate for the whole API: nothing except login/register/health is reachable without a valid token.
export function requireAuthenticated(req, res, next) {
  try {
    if (!authenticate(req)) {
      return res.status(401).json(UNAUTHENTICATED);
    }
    next();
  } catch (error) {
    console.error("Authentication is not configured:", error.message);
    res.status(500).json({ message: "Server authentication is not configured." });
  }
}

export function authorize(minRole) {
  return (req, res, next) => {
    let user;
    try {
      user = authenticate(req);
    } catch (error) {
      console.error("Authentication is not configured:", error.message);
      return res.status(500).json({ message: "Server authentication is not configured." });
    }

    if (!user) {
      return res.status(401).json(UNAUTHENTICATED);
    }

    const userRole = effectiveRole(user);
    if (roleLevels[userRole] < roleLevels[minRole]) {
      // Accountant staff category gets manager-level access (salary / accounting routes).
      const isAccountant = user.staffCategory === "Accountant";
      if (!(isAccountant && roleLevels.manager >= roleLevels[minRole])) {
        return res.status(403).json({
          message: `Role '${userRole}' cannot access this action. Required role: ${minRole}.`
        });
      }
    }

    req.userRole = userRole;
    req.role = userRole;
    req.user = user;
    next();
  };
}

/**
 * Dynamic RBAC route guard backed by can(db, user, moduleKey, action).
 * Logs rejected attempts to immutable db.auditLogs.
 */
export function requirePermission(moduleKey, action) {
  return (req, res, next) => {
    let user;
    try {
      user = authenticate(req);
    } catch (error) {
      console.error("Authentication is not configured:", error.message);
      return res.status(500).json({ message: "Server authentication is not configured." });
    }

    if (!user) {
      return res.status(401).json(UNAUTHENTICATED);
    }

    const db = readDb();
    const rawComp = req.header("x-company-id") || req.query?.companyId || req.body?.companyId || user.companyId || null;
    const companyId = rawComp && rawComp !== "all" ? Number(rawComp) : (user.companyId ? Number(user.companyId) : null);
    const decision = can(db, user, moduleKey, action, { companyId });

    if (!decision.allowed) {
      try {
        recordAudit(db, {
          req,
          actor: user,
          companyId,
          moduleKey,
          action: "access_denied",
          recordType: moduleKey,
          summary: `Denied ${action} on ${moduleKey} (${decision.reason})`
        });
        writeDb(db);
      } catch {
        // Do not mask the 403 response if audit persistence fails
      }
      return res.status(403).json({
        message: `Access denied: you do not have permission to ${action} in ${moduleKey}.`,
        reason: decision.reason
      });
    }

    req.userRole = effectiveRole(user);
    req.role = req.userRole;
    req.user = user;
    req.permissionScope = decision.scope;
    next();
  };
}
