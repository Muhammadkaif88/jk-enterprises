import crypto from "node:crypto";

let customFetch = null;

// Test hook: lets automated tests stub Google OAuth & Drive HTTP requests without network access.
export function __setDriveFetchForTests(fn) {
  customFetch = fn;
}

function getFetch() {
  return customFetch || fetch;
}

function getDriveConfig() {
  const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID || "").trim();
  const clientId = String(process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || "").trim();
  const refreshToken = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || "").trim();
  const serviceAccountRaw = String(process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON || "").trim();

  if (folderId && clientId && clientSecret && refreshToken) {
    return { mode: "oauth2", folderId, clientId, clientSecret, refreshToken };
  }
  if (folderId && serviceAccountRaw) {
    return { mode: "service_account", folderId, serviceAccountRaw };
  }
  return null;
}

export function getGoogleDriveStatus() {
  const cfg = getDriveConfig();
  return {
    configured: Boolean(cfg),
    mode: cfg ? cfg.mode : null
  };
}

export function isGoogleDriveConfigured() {
  return Boolean(getDriveConfig());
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
  const res = await doFetch(
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentFolderId]
      })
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

export async function syncProjectToGoogleDrive(project) {
  const cfg = getDriveConfig();
  if (!cfg) {
    return null;
  }

  const accessToken = await getAccessToken(cfg);
  const safeCompany = sanitizeFileName(project.companyName || "Edukkit", "Edukkit");
  const safeProject = sanitizeFileName(project.projectName || `Project-${project.id}`, `Project-${project.id}`);
  const folderName = `${safeCompany} - ${safeProject}`;

  const folder = project.driveFolderId
    ? { id: project.driveFolderId, url: `https://drive.google.com/drive/folders/${project.driveFolderId}` }
    : await createDriveFolder(accessToken, cfg.folderId, folderName);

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
