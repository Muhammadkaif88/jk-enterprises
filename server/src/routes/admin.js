import crypto from "node:crypto";
import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { readDb, sanitizeDbForExport, writeDb } from "../data/store.js";
import { recordAudit } from "../services/auditLog.js";

export const adminRouter = Router();

function recordVerifiedBackup(db, { req, backupType, storageRef, payloadJson }) {
  if (!Array.isArray(db.backupHistory)) db.backupHistory = [];
  const checksumSha256 = crypto.createHash("sha256").update(payloadJson).digest("hex");
  const nextId = db.backupHistory.reduce((m, b) => Math.max(m, Number(b.id) || 0), 0) + 1;
  const entry = {
    id: nextId,
    backupType,
    status: "verified",
    storageRef,
    checksumSha256,
    rowCounts: {
      companies: (db.companies || []).length,
      users: (db.users || []).length,
      billing: (db.billing || []).length,
      finance: (db.finance || []).length,
      inventory: (db.inventory || []).length,
      projects: (db.projects || []).length,
      customers: (db.customers || []).length,
      payments: (db.payments || []).length
    },
    createdBy: req?.user?.email || "system",
    createdAt: new Date().toISOString(),
    verifiedAt: new Date().toISOString()
  };
  db.backupHistory.unshift(entry);
  if (db.backupHistory.length > 100) db.backupHistory.length = 100;
  return entry;
}

adminRouter.get("/export", authorize("admin"), (req, res) => {
  try {
    const rawDb = readDb();
    const exported = sanitizeDbForExport(rawDb);
    const payload = JSON.stringify(exported, null, 2);
    recordVerifiedBackup(rawDb, {
      req,
      backupType: "manual",
      storageRef: "download:jk_compy_backup.json",
      payloadJson: payload
    });
    writeDb(rawDb);
    res.setHeader("Content-Disposition", "attachment; filename=jk_compy_backup.json");
    res.setHeader("Content-Type", "application/json");
    res.send(payload);
  } catch (error) {
    res.status(500).json({ message: "Failed to export data: " + error.message });
  }
});

adminRouter.post("/import", authorize("admin"), (req, res) => {
  try {
    const data = req.body;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return res.status(400).json({ message: "Invalid backup file format." });
    }
    for (const key of ["companies", "users", "staff"]) {
      if (!Array.isArray(data[key])) {
        return res.status(400).json({ message: `Invalid backup file: "${key}" list is missing.` });
      }
    }
    if (data.companies.length === 0) {
      return res.status(400).json({ message: "Invalid backup file: it contains no companies." });
    }
    // A restore must never lock everybody out: require at least one approved admin who can log in.
    const hasUsableAdmin = data.users.some(
      (user) => user?.role === "admin" && user.approvalStatus === "approved" && user.password && !user.disabled
    );
    if (!hasUsableAdmin) {
      return res.status(400).json({ message: "Invalid backup file: it has no approved admin account." });
    }
    // Keep existing server-only OAuth credentials if restoring from a sanitized backup export.
    const currentDb = readDb();
    const existingDrive = currentDb.integrations?.googleDrive;
    const nextData = { ...data };
    if (existingDrive && (existingDrive.refreshTokenEncrypted || existingDrive.refreshToken)) {
      const incomingDrive = nextData.integrations?.googleDrive;
      if (!incomingDrive || (!incomingDrive.refreshTokenEncrypted && !incomingDrive.refreshToken)) {
        nextData.integrations = {
          ...(nextData.integrations || {}),
          googleDrive: existingDrive
        };
      }
    }
    writeDb(nextData);
    res.json({ message: "Data imported successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to import data: " + error.message });
  }
});
