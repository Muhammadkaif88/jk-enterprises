const MAX_JSON_AUDIT_ENTRIES = 5000;

function extractClientIp(req) {
  if (!req) return "";
  const forwarded = req.header?.("x-forwarded-for");
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return String(req.ip || req.socket?.remoteAddress || "").slice(0, 64);
}

/**
 * Prepends an immutable audit log entry onto db.auditLogs.
 * Ordinary users have no API to edit or delete audit log entries.
 */
export function recordAudit(
  db,
  {
    req = null,
    actor = null,
    companyId = null,
    moduleKey,
    action,
    recordType = "",
    recordId = "",
    summary = "",
    beforeData = null,
    afterData = null
  }
) {
  if (!db) return null;
  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
  }

  const user = actor || req?.user || null;
  const nextId = db.auditLogs.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0) + 1;

  const entry = {
    id: nextId,
    companyId: companyId !== undefined && companyId !== null ? Number(companyId) : (user?.companyId ? Number(user.companyId) : null),
    actorUserId: user?.id ? Number(user.id) : null,
    actorEmail: String(user?.email || "system"),
    actorName: String(user?.fullName || ""),
    moduleKey: String(moduleKey || "system"),
    action: String(action || "update"),
    recordType: String(recordType || ""),
    recordId: String(recordId ?? ""),
    summary: String(summary || ""),
    beforeData: beforeData ?? null,
    afterData: afterData ?? null,
    ipAddress: extractClientIp(req),
    userAgent: req ? String(req.header?.("user-agent") || "").slice(0, 200) : "",
    createdAt: new Date().toISOString()
  };

  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > MAX_JSON_AUDIT_ENTRIES) {
    db.auditLogs.length = MAX_JSON_AUDIT_ENTRIES;
  }
  return entry;
}
