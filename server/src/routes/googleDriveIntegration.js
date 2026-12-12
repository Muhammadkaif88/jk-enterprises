import crypto from "node:crypto";
import { Router } from "express";
import { authorize } from "../middleware/rbac.js";
import { flushDbWrites, readDb, sanitizeDbForExport, writeDb } from "../data/store.js";
import { recordAudit } from "../services/auditLog.js";
import { signOAuthState, verifyOAuthState } from "../security/session.js";
import {
  buildGoogleDriveAuthUrl,
  completeGoogleDriveOAuth,
  getGoogleDriveStatus,
  isGoogleDriveConfigured,
  isOAuthClientConfigured,
  uploadDatabaseBackupToGoogleDrive
} from "../services/googleDrive.js";

export const googleDriveIntegrationRouter = Router();

function getRequestApiOrigin(req) {
  const protoHeader = String(req.header("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
  const hostHeader = String(req.header("x-forwarded-host") || req.header("host") || "").split(",")[0].trim();
  if (!hostHeader) {
    return "";
  }
  return `${protoHeader}://${hostHeader}`;
}

function resolveRedirectUri(req) {
  const explicit = String(process.env.GOOGLE_DRIVE_REDIRECT_URI || "").trim();
  if (explicit) return explicit;
  const apiOrigin = getRequestApiOrigin(req);
  if (!apiOrigin) {
    throw new Error("Could not determine callback URL host for Google OAuth.");
  }
  return `${apiOrigin}/api/integrations/google-drive/callback`;
}

function resolveReturnOrigin(req) {
  const originHeader = String(req.header("origin") || "").trim();
  if (/^https?:\/\/[^/\s]+$/i.test(originHeader)) {
    return originHeader;
  }
  const refererHeader = String(req.header("referer") || "").trim();
  if (/^https?:\/\/[^/\s]+/i.test(refererHeader)) {
    try {
      return new URL(refererHeader).origin;
    } catch {
      // fall through to API origin
    }
  }
  return getRequestApiOrigin(req) || "http://localhost:5173";
}

function buildReturnRedirectUrl(returnOrigin, params) {
  const search = new URLSearchParams({
    section: "settings",
    tab: "backup",
    ...params
  });
  return `${returnOrigin}/?${search.toString()}`;
}

googleDriveIntegrationRouter.get("/status", authorize("admin"), (_req, res) => {
  res.json(getGoogleDriveStatus(readDb()));
});

googleDriveIntegrationRouter.get("/auth-url", authorize("admin"), (req, res) => {
  if (!isOAuthClientConfigured()) {
    return res.status(400).json({
      message: "Google OAuth is not configured on the server. Add GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET in environment variables."
    });
  }
  try {
    const redirectUri = resolveRedirectUri(req);
    const returnOrigin = resolveReturnOrigin(req);
    const state = signOAuthState({
      purpose: "gdrive-oauth",
      uid: req.user.id,
      nonce: crypto.randomBytes(16).toString("hex"),
      redirectUri,
      returnOrigin
    });
    const authUrl = buildGoogleDriveAuthUrl({ state, redirectUri });
    res.json({ authUrl });
  } catch (err) {
    res.status(500).json({ message: err.message || "Failed to generate Google sign-in link." });
  }
});

googleDriveIntegrationRouter.get("/callback", async (req, res) => {
  const statePayload = verifyOAuthState(req.query.state, "gdrive-oauth");
  if (!statePayload) {
    return res.status(400).type("html").send("<h3>Invalid or expired Google authorization state. Please return to Settings and try connecting again.</h3>");
  }

  const returnOrigin = /^https?:\/\/[^/\s]+$/i.test(String(statePayload.returnOrigin || ""))
    ? statePayload.returnOrigin
    : getRequestApiOrigin(req);

  const db = readDb();
  const adminUser = (db.users || []).find((u) => u.id === statePayload.uid);
  if (!adminUser || adminUser.role !== "admin" || adminUser.approvalStatus !== "approved" || adminUser.disabled === true) {
    return res.status(403).type("html").send("<h3>Only an active approved admin can connect Google Drive.</h3>");
  }

  if (req.query.error) {
    return res.redirect(
      buildReturnRedirectUrl(returnOrigin, {
        drive: "error",
        reason: String(req.query.error).slice(0, 80)
      })
    );
  }

  const code = String(req.query.code || "").trim();
  if (!code) {
    return res.redirect(
      buildReturnRedirectUrl(returnOrigin, {
        drive: "error",
        reason: "missing_code"
      })
    );
  }

  try {
    const connected = await completeGoogleDriveOAuth({
      code,
      redirectUri: statePayload.redirectUri
    });

    const previous = db.integrations?.googleDrive;
    const sameEmail = previous?.connectedEmail && previous.connectedEmail === connected.connectedEmail;

    db.integrations = {
      ...(db.integrations || {}),
      googleDrive: {
        mode: "oauth2",
        connectedEmail: connected.connectedEmail,
        refreshTokenEncrypted: connected.refreshTokenEncrypted,
        rootFolderId: connected.rootFolderId,
        rootFolderUrl: connected.rootFolderUrl,
        projectsFolderId: connected.projectsFolderId,
        projectsFolderUrl: connected.projectsFolderUrl,
        backupsFolderId: connected.backupsFolderId,
        backupsFolderUrl: connected.backupsFolderUrl,
        connectedBy: adminUser.id,
        connectedAt: new Date().toISOString(),
        lastBackupAt: sameEmail ? (previous.lastBackupAt || null) : null,
        lastBackupFileName: sameEmail ? (previous.lastBackupFileName || null) : null,
        lastBackupUrl: sameEmail ? (previous.lastBackupUrl || null) : null
      }
    };

    writeDb(db);
    await flushDbWrites();

    return res.redirect(buildReturnRedirectUrl(returnOrigin, { drive: "connected" }));
  } catch (err) {
    console.error("Google Drive OAuth callback failed:", err);
    return res.redirect(
      buildReturnRedirectUrl(returnOrigin, {
        drive: "error",
        reason: "oauth_failed"
      })
    );
  }
});

googleDriveIntegrationRouter.post("/disconnect", authorize("admin"), (_req, res) => {
  const db = readDb();
  db.integrations = {
    ...(db.integrations || {}),
    googleDrive: null
  };
  writeDb(db);
  res.json({
    message: "Google Drive account disconnected.",
    status: getGoogleDriveStatus(db)
  });
});

googleDriveIntegrationRouter.post("/backup", authorize("admin"), async (req, res) => {
  const db = readDb();
  if (!isGoogleDriveConfigured(db)) {
    return res.status(400).json({
      message: "Google Drive is not connected yet. Connect a Gmail account in Settings -> Backup & Restore first."
    });
  }
  try {
    const result = await uploadDatabaseBackupToGoogleDrive(db);
    if (result.source === "settings" && db.integrations?.googleDrive) {
      db.integrations.googleDrive.lastBackupAt = result.backedUpAt;
      db.integrations.googleDrive.lastBackupFileName = result.fileName;
      db.integrations.googleDrive.lastBackupUrl = result.fileUrl;
    }
    if (!Array.isArray(db.backupHistory)) db.backupHistory = [];
    const payload = JSON.stringify(sanitizeDbForExport(db), null, 2);
    const nextBackupId = db.backupHistory.reduce((m, b) => Math.max(m, Number(b.id) || 0), 0) + 1;
    db.backupHistory.unshift({
      id: nextBackupId,
      backupType: "google_drive",
      status: "verified",
      storageRef: result.fileUrl || result.fileName,
      checksumSha256: crypto.createHash("sha256").update(payload).digest("hex"),
      rowCounts: {
        companies: (db.companies || []).length,
        billing: (db.billing || []).length,
        customers: (db.customers || []).length,
        payments: (db.payments || []).length
      },
      createdBy: req.user?.email || "system",
      createdAt: result.backedUpAt,
      verifiedAt: result.backedUpAt
    });
    if (db.backupHistory.length > 100) db.backupHistory.length = 100;
    recordAudit(db, {
      req,
      moduleKey: "settings",
      action: "export",
      recordType: "backup",
      recordId: nextBackupId,
      summary: `Uploaded verified backup ${result.fileName} to Google Drive`
    });
    writeDb(db);
    return res.json({
      message: "Database backup uploaded to Google Drive.",
      fileName: result.fileName,
      fileUrl: result.fileUrl,
      backedUpAt: result.backedUpAt,
      status: getGoogleDriveStatus(db)
    });
  } catch (err) {
    return res.status(502).json({
      message: `Google Drive backup failed: ${err.message}`
    });
  }
});
