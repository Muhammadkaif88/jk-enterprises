import crypto from "node:crypto";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "../security/session.js";
import { sanitizeDbForExport } from "../security/sanitizeExport.js";

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/userinfo.email"
].join(" ");

let customFetch = null;

// Test hook: lets automated tests stub Google OAuth & Drive HTTP requests without network access.
export function __setDriveFetchForTests(fn) {
  customFetch = fn;
}

function getFetch() {
  return customFetch || fetch;
}

function getOAuthClientCredentials() {
  const clientId = String(process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isOAuthClientConfigured() {
  return Boolean(getOAuthClientCredentials());
}

function getDriveConfig(db = null) {
  const oauthClient = getOAuthClientCredentials();
  const dbDrive = db?.integrations?.googleDrive;

  if (dbDrive && oauthClient && (dbDrive.refreshTokenEncrypted || dbDrive.refreshToken)) {
    const refreshToken = decryptIntegrationSecret(dbDrive.refreshTokenEncrypted || dbDrive.refreshToken);
    const rootFolderId = String(dbDrive.rootFolderId || "").trim();
    if (refreshToken && rootFolderId) {
      return {
        source: "settings",
        mode: "oauth2",
        clientId: oauthClient.clientId,
        clientSecret: oauthClient.clientSecret,
        refreshToken,
        folderId: rootFolderId,
        projectsFolderId: String(dbDrive.projectsFolderId || rootFolderId).trim(),
        backupsFolderId: String(dbDrive.backupsFolderId || rootFolderId).trim(),
        connectedEmail: dbDrive.connectedEmail || ""
      };
    }
  }

  const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID || "").trim();
  const refreshToken = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || "").trim();
  const serviceAccountRaw = String(process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON || "").trim();

  if (folderId && oauthClient && refreshToken) {
    return {
      source: "env",
      mode: "oauth2",
      clientId: oauthClient.clientId,
      clientSecret: oauthClient.clientSecret,
      refreshToken,
      folderId,
      projectsFolderId: folderId,
      backupsFolderId: folderId,
      connectedEmail: ""
    };
  }
  if (folderId && serviceAccountRaw) {
    return {
      source: "env",
      mode: "service_account",
      folderId,
      projectsFolderId: folderId,
      backupsFolderId: folderId,
      serviceAccountRaw,
      connectedEmail: ""
    };
  }
  return null;
}

export function getGoogleDriveStatus(db = null) {
  const cfg = getDriveConfig(db);
  const dbDrive = db?.integrations?.googleDrive || null;
  const fromSettings = cfg?.source === "settings" && dbDrive;
  return {
    configured: Boolean(cfg),
    source: cfg ? cfg.source : null,
    mode: cfg ? cfg.mode : null,
    oauthClientConfigured: isOAuthClientConfigured(),
    connectedEmail: fromSettings ? (dbDrive.connectedEmail || null) : null,
    rootFolderUrl: fromSettings ? (dbDrive.rootFolderUrl || null) : null,
    projectsFolderUrl: fromSettings ? (dbDrive.projectsFolderUrl || null) : null,
    backupsFolderUrl: fromSettings ? (dbDrive.backupsFolderUrl || null) : null,
    connectedAt: fromSettings ? (dbDrive.connectedAt || null) : null,
    lastBackupAt: dbDrive?.lastBackupAt || null,
    lastBackupFileName: dbDrive?.lastBackupFileName || null,
    lastBackupUrl: dbDrive?.lastBackupUrl || null
  };
}

export function isGoogleDriveConfigured(db = null) {
  return Boolean(getDriveConfig(db));
}

export function buildGoogleDriveAuthUrl({ state, redirectUri }) {
  const oauthClient = getOAuthClientCredentials();
  if (!oauthClient) {
    throw new Error("Google OAuth client is not configured (missing GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET).");
  }
  const params = new URLSearchParams({
    client_id: oauthClient.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_OAUTH_SCOPES,
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getAccessToken(cfg) {
  const doFetch = getFetch();

  if (cfg.mode === "oauth2") {
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token"
    });
    const res = await doFetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.error || `Google OAuth failed (HTTP ${res.status})`);
    }
    return data.access_token;
  }

  // Service Account RS256 JWT exchange (for Google Workspace Shared Drives)
  const sa = JSON.parse(cfg.serviceAccountRaw);
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/drive.file",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now
    })
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = signer
    .sign(sa.private_key, "base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: `${header}.${claim}.${signature}`
  });
  const res = await doFetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google Service Account auth failed (HTTP ${res.status})`);
  }
  return data.access_token;
}

async function createDriveFolder(accessToken, parentFolderId, folderName) {
  const doFetch = getFetch();
  const body = {
    name: folderName,
    mimeType: DRIVE_FOLDER_MIME
  };
  if (parentFolderId) {
    body.parents = [parentFolderId];
  }
  const res = await doFetch(
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || `Failed to create Drive folder (HTTP ${res.status})`);
  }
  return {
    id: data.id,
    url: data.webViewLink || `https://drive.google.com/drive/folders/${data.id}`
  };
}

async function findOrCreateDriveFolder(accessToken, parentFolderId, folderName) {
  const doFetch = getFetch();
  const escapedName = String(folderName || "").replace(/'/g, "\\'");
  const parentClause = parentFolderId ? `'${parentFolderId}' in parents` : `'root' in parents`;
  const query = `name='${escapedName}' and mimeType='${DRIVE_FOLDER_MIME}' and ${parentClause} and trashed=false`;
  const searchRes = await doFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,webViewLink)`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  if (searchRes.ok) {
    const searchData = await searchRes.json();
    const existing = Array.isArray(searchData.files) ? searchData.files[0] : null;
    if (existing?.id) {
      return {
        id: existing.id,
        url: existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`
      };
    }
  }
  return createDriveFolder(accessToken, parentFolderId, folderName);
}

async function fetchGoogleUserEmail(accessToken) {
  const doFetch = getFetch();
  const res = await doFetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (res.ok) {
    const data = await res.json();
    if (data?.email) return String(data.email).trim();
  }
  const aboutRes = await doFetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (aboutRes.ok) {
    const aboutData = await aboutRes.json();
    if (aboutData?.user?.emailAddress) return String(aboutData.user.emailAddress).trim();
  }
  return "";
}

export async function completeGoogleDriveOAuth({ code, redirectUri }) {
  const oauthClient = getOAuthClientCredentials();
  if (!oauthClient) {
    throw new Error("Google OAuth client is not configured on the server.");
  }
  const doFetch = getFetch();
  const body = new URLSearchParams({
    code: String(code || ""),
    client_id: oauthClient.clientId,
    client_secret: oauthClient.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code"
  });

  const tokenRes = await doFetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || `Google OAuth code exchange failed (HTTP ${tokenRes.status})`);
  }
  if (!tokenData.refresh_token) {
    throw new Error("Google did not return a refresh token. Please remove prior app access in Google Account permissions and reconnect.");
  }

  const accessToken = tokenData.access_token;
  const connectedEmail = await fetchGoogleUserEmail(accessToken);
  const rootFolder = await findOrCreateDriveFolder(accessToken, null, "Edukkit ERP");
  const projectsFolder = await findOrCreateDriveFolder(accessToken, rootFolder.id, "Projects");
  const backupsFolder = await findOrCreateDriveFolder(accessToken, rootFolder.id, "Backups");

  return {
    connectedEmail,
    refreshTokenEncrypted: encryptIntegrationSecret(tokenData.refresh_token),
    rootFolderId: rootFolder.id,
    rootFolderUrl: rootFolder.url,
    projectsFolderId: projectsFolder.id,
    projectsFolderUrl: projectsFolder.url,
    backupsFolderId: backupsFolder.id,
    backupsFolderUrl: backupsFolder.url
  };
}

async function uploadBufferToDrive(accessToken, folderId, fileName, mimeType, buffer) {
  const doFetch = getFetch();
  const boundary = `edukkit_${crypto.randomBytes(8).toString("hex")}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId]
  });

  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType || "application/octet-stream"}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const payload = Buffer.concat([head, buffer, tail]);

  const res = await doFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body: payload
    }
  );
  const data = await res.json();
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || `Failed to upload ${fileName} to Drive (HTTP ${res.status})`);
  }
  return {
    id: data.id,
    name: data.name || fileName,
    url: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`
  };
}

function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ""));
  if (!match) return null;
  return {
    mimeType: match[1] || "application/octet-stream",
    buffer: Buffer.from(match[2], "base64")
  };
}

function sanitizeFileName(value, fallback) {
  const clean = String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim();
  return clean || fallback;
}

export async function syncProjectToGoogleDrive(project, db = null) {
  const cfg = getDriveConfig(db);
  if (!cfg) {
    return null;
  }

  const accessToken = await getAccessToken(cfg);
  const safeCompany = sanitizeFileName(project.companyName || "Edukkit", "Edukkit");
  const safeProject = sanitizeFileName(project.projectName || `Project-${project.id}`, `Project-${project.id}`);
  const folderName = `${safeCompany} - ${safeProject}`;

  const folder = project.driveFolderId
    ? { id: project.driveFolderId, url: `https://drive.google.com/drive/folders/${project.driveFolderId}` }
    : await createDriveFolder(accessToken, cfg.projectsFolderId, folderName);

  const uploadedFiles = [];

  // 1. Upload structured project summary text file
  const summaryLines = [
    `Project Name: ${project.projectName || ""}`,
    `Company: ${project.companyName || ""}`,
    `Created At: ${project.createdAt || new Date().toISOString()}`,
    `Used Components: ${(project.usedComponents || []).join(", ") || "None"}`,
    "",
    "--- Project Details ---",
    project.projectDetails || "No details provided.",
    ""
  ];
  const summaryUpload = await uploadBufferToDrive(
    accessToken,
    folder.id,
    "project-summary.txt",
    "text/plain",
    Buffer.from(summaryLines.join("\n"), "utf8")
  );
  uploadedFiles.push(summaryUpload);

  // 2. Upload project code if provided
  if (String(project.projectCode || "").trim()) {
    const codeUpload = await uploadBufferToDrive(
      accessToken,
      folder.id,
      "project-code.txt",
      "text/plain",
      Buffer.from(String(project.projectCode), "utf8")
    );
    uploadedFiles.push(codeUpload);
  }

  // 3. Upload circuit diagrams & project files (base64 data URLs)
  const syncAttachmentList = async (list, prefix) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      if (!file || file.driveUrl) continue;
      const parsed = parseDataUrl(file.dataUrl);
      if (!parsed) continue;
      const fileName = sanitizeFileName(file.name, `${prefix}-${i + 1}`);
      const uploaded = await uploadBufferToDrive(
        accessToken,
        folder.id,
        fileName,
        file.type || parsed.mimeType,
        parsed.buffer
      );
      file.driveUrl = uploaded.url;
      file.driveFileId = uploaded.id;
      uploadedFiles.push(uploaded);
    }
  };

  await syncAttachmentList(project.circuitAttachments, "circuit");
  await syncAttachmentList(project.projectFiles, "file");

  return {
    folderId: folder.id,
    folderUrl: folder.url,
    uploadedCount: uploadedFiles.length,
    syncedAt: new Date().toISOString()
  };
}

export async function uploadDatabaseBackupToGoogleDrive(db) {
  const cfg = getDriveConfig(db);
  if (!cfg) {
    throw new Error("Google Drive is not connected. Connect a Google account in Settings -> Backup & Restore first.");
  }

  const accessToken = await getAccessToken(cfg);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fileName = `edukkit-erp-backup-${timestamp}.json`;
  const snapshot = JSON.stringify(sanitizeDbForExport(db), null, 2);

  const uploaded = await uploadBufferToDrive(
    accessToken,
    cfg.backupsFolderId,
    fileName,
    "application/json",
    Buffer.from(snapshot, "utf8")
  );

  return {
    fileId: uploaded.id,
    fileName: uploaded.name || fileName,
    fileUrl: uploaded.url,
    backedUpAt: new Date().toISOString(),
    source: cfg.source
  };
}
