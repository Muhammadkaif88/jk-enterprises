function getAccessibleCompanyIds(user) {
  return [...new Set([user?.companyId, user?.secondaryCompanyId].map((value) => Number(value)).filter(Boolean))];
}

export function getRequestedCompanyId(req) {
  const raw = req.query.companyId || req.header("x-company-id") || "all";
  const user = req.user; // set by the authentication middleware from a verified token

  if (!user) {
    return -1; // no verified user: match nothing
  }

  if (user.role === "admin") {
    return raw === "all" ? "all" : Number(raw);
  }

  const accessibleCompanyIds = getAccessibleCompanyIds(user);
  if (!accessibleCompanyIds.length) {
    return -1; // a non-admin with no company assigned sees nothing
  }

  if (raw === "all") {
    return accessibleCompanyIds[0];
  }

  const requestedCompanyId = Number(raw);
  return accessibleCompanyIds.includes(requestedCompanyId) ? requestedCompanyId : accessibleCompanyIds[0];
}

export function scopeRecords(records, companyId) {
  if (companyId === "all") {
    return records;
  }
  return records.filter((entry) => Number(entry.companyId) === Number(companyId));
}

export function resolveCompany(db, companyId) {
  return db.companies.find((entry) => entry.id === Number(companyId)) || null;
}

export function assertRecordInScope(res, record, scopedCompanyId) {
  if (scopedCompanyId === "all") {
    return true;
  }
  if (!record || Number(record.companyId) !== Number(scopedCompanyId)) {
    res.status(404).json({ message: "Record not found." });
    return false;
  }
  return true;
}
