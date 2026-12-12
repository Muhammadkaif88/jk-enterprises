import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";
import { __setDriveFetchForTests } from "../src/services/googleDrive.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);

let adminToken;
let techToken;
let managerToken;

const DRIVE_ENV_KEYS = [
  "GOOGLE_DRIVE_FOLDER_ID",
  "GOOGLE_DRIVE_CLIENT_ID",
  "GOOGLE_DRIVE_CLIENT_SECRET",
  "GOOGLE_DRIVE_REFRESH_TOKEN",
  "GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON",
  "GOOGLE_DRIVE_REDIRECT_URI"
];

function clearDriveEnv() {
  for (const k of DRIVE_ENV_KEYS) delete process.env[k];
  __setDriveFetchForTests(null);
}

before(async () => {
  clearDriveEnv();

  const adminLogin = await api.post("/auth/login", {
    email: "owner@jkcompy.local",
    password: "Admin-Test-Pass-1"
  });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const techCreated = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Drive Test Tech",
      email: "drivetech@jkcompy.local",
      role: "technician",
      password: "Tech-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(techCreated.status, 201);

  const mgrCreated = await api.post(
    "/team",
    {
      companyId: 1,
      fullName: "Drive Test Manager",
      email: "drivemgr@jkcompy.local",
      role: "manager",
      password: "Mgr-Test-Pass-1"
    },
    { token: adminToken }
  );
  assert.equal(mgrCreated.status, 201);

  techToken = (await api.post("/auth/login", { email: "drivetech@jkcompy.local", password: "Tech-Test-Pass-1" })).body.token;
  managerToken = (await api.post("/auth/login", { email: "drivemgr@jkcompy.local", password: "Mgr-Test-Pass-1" })).body.token;
});

afterEach(() => clearDriveEnv());
after(() => server.close());

describe("Google Drive Settings OAuth2, Cloud Backup & Project Sync", () => {
  it("blocks non-admin users from accessing Drive integration settings and actions", async () => {
    for (const token of [techToken, managerToken]) {
      assert.equal((await api.get("/integrations/google-drive/status", { token })).status, 403);
      assert.equal((await api.get("/integrations/google-drive/auth-url", { token })).status, 403);
      assert.equal((await api.post("/integrations/google-drive/backup", {}, { token })).status, 403);
      assert.equal((await api.post("/integrations/google-drive/disconnect", {}, { token })).status, 403);
    }
  });

  it("rejects tampered or missing OAuth state in callback", async () => {
    const missing = await fetch(`${base}/integrations/google-drive/callback?code=abc`);
    assert.equal(missing.status, 400);

    const tampered = await fetch(`${base}/integrations/google-drive/callback?code=abc&state=forged.state`);
    assert.equal(tampered.status, 400);
  });

  it("connects a Gmail via OAuth callback, hides tokens everywhere, uploads backup, and syncs projects", async () => {
    process.env.GOOGLE_DRIVE_CLIENT_ID = "oauth-client-id";
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = "oauth-client-secret";

    const secretRefreshToken = "1//super-secret-refresh-token-value";
    const uploadedMultipartBodies = [];
    const createdFolderParents = [];

    __setDriveFetchForTests(async (url, opts) => {
      if (url.includes("oauth2.googleapis.com/token")) {
        const params = new URLSearchParams(opts.body);
        if (params.get("grant_type") === "authorization_code") {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              access_token: "oauth-access-token",
              refresh_token: secretRefreshToken
            })
          };
        }
        assert.equal(params.get("refresh_token"), secretRefreshToken);
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: "fresh-access-token" })
        };
      }

      if (url.includes("oauth2/v2/userinfo")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ email: "founder.edukkit@gmail.com" })
        };
      }

      if (url.includes("/drive/v3/files") && opts?.method === "GET") {
        // Pretend folders don't exist yet so creation runs deterministically
        return { ok: true, status: 200, json: async () => ({ files: [] }) };
      }

      if (url.includes("/drive/v3/files") && opts?.method === "POST" && !url.includes("/upload/")) {
        const body = JSON.parse(opts.body);
        createdFolderParents.push({ name: body.name, parents: body.parents || [] });
        const idMap = {
          "Edukkit ERP": "root-folder-100",
          Projects: "projects-folder-200",
          Backups: "backups-folder-300"
        };
        const id = idMap[body.name] || `proj-sub-${createdFolderParents.length}`;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id,
            webViewLink: `https://drive.google.com/drive/folders/${id}`
          })
        };
      }

      if (url.includes("/upload/drive/v3/files")) {
        uploadedMultipartBodies.push(Buffer.isBuffer(opts.body) ? opts.body.toString("utf8") : String(opts.body));
        const n = uploadedMultipartBodies.length;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: `uploaded-${n}`,
            name: n === 1 ? "edukkit-erp-backup.json" : `file-${n}`,
            webViewLink: `https://drive.google.com/file/d/uploaded-${n}/view`
          })
        };
      }

      throw new Error(`Unexpected Drive fetch call: ${url}`);
    });

    // 1. Admin gets auth-url
    const authRes = await api.get("/integrations/google-drive/auth-url", {
      token: adminToken,
      headers: { Origin: "http://localhost:5173" }
    });
    assert.equal(authRes.status, 200);
    const parsedAuth = new URL(authRes.body.authUrl);
    assert.equal(parsedAuth.origin, "https://accounts.google.com");
    assert.match(parsedAuth.searchParams.get("scope") || "", /drive\.file/);
    assert.match(parsedAuth.searchParams.get("scope") || "", /userinfo\.email/);
    assert.equal(parsedAuth.searchParams.get("access_type"), "offline");
    const state = parsedAuth.searchParams.get("state");
    assert.ok(state);

    // 2. Callback simulates Google returning authorization code
    const cbRes = await fetch(`${base}/integrations/google-drive/callback?code=auth-code-123&state=${encodeURIComponent(state)}`, {
      redirect: "manual"
    });
    assert.equal(cbRes.status, 302);
    const redirectLocation = cbRes.headers.get("location");
    assert.ok(redirectLocation.includes("http://localhost:5173/?section=settings&tab=backup&drive=connected"));

    // Verify folder hierarchy created: Edukkit ERP -> Projects, Backups
    assert.deepEqual(createdFolderParents.slice(0, 3), [
      { name: "Edukkit ERP", parents: [] },
      { name: "Projects", parents: ["root-folder-100"] },
      { name: "Backups", parents: ["root-folder-100"] }
    ]);

    // 3. Status endpoint shows connected Gmail & folder URLs, NEVER refresh token
    const statusRes = await api.get("/integrations/google-drive/status", { token: adminToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.configured, true);
    assert.equal(statusRes.body.source, "settings");
    assert.equal(statusRes.body.connectedEmail, "founder.edukkit@gmail.com");
    assert.equal(statusRes.body.rootFolderUrl, "https://drive.google.com/drive/folders/root-folder-100");
    assert.equal(JSON.stringify(statusRes.body).includes(secretRefreshToken), false);
    assert.equal(statusRes.body.refreshToken, undefined);
    assert.equal(statusRes.body.refreshTokenEncrypted, undefined);

    // 4. Backup endpoint uploads sanitized DB to Backups folder without leaking tokens
    const backupRes = await api.post("/integrations/google-drive/backup", {}, { token: adminToken });
    assert.equal(backupRes.status, 200);
    assert.equal(backupRes.body.status.lastBackupUrl, "https://drive.google.com/file/d/uploaded-1/view");
    assert.ok(uploadedMultipartBodies[0].includes('"backups-folder-300"'));
    assert.equal(uploadedMultipartBodies[0].includes(secretRefreshToken), false, "Drive backup must not leak refresh token");
    assert.equal(uploadedMultipartBodies[0].includes("refreshTokenEncrypted"), false, "Drive backup must strip encrypted token");

    // 5. /api/admin/export download also strips Drive credentials
    const exportRes = await api.get("/admin/export", { token: adminToken });
    assert.equal(exportRes.status, 200);
    const exportJson = JSON.stringify(exportRes.body);
    assert.equal(exportJson.includes(secretRefreshToken), false);
    assert.equal(exportJson.includes("refreshTokenEncrypted"), false);
    assert.ok(exportRes.body.integrations?.googleDrive?.connectedEmail === "founder.edukkit@gmail.com");

    // 6. Project Vault auto-syncs into connected user's Projects folder without needing env vars
    const projRes = await api.post(
      "/projects",
      {
        companyId: 1,
        projectName: "OAuth Auto Sync Bot",
        projectCode: "console.log('hi');",
        projectDetails: "Testing Settings-connected Drive sync"
      },
      { token: adminToken }
    );
    assert.equal(projRes.status, 201);
    assert.ok(projRes.body.driveFolderId);
    assert.ok(
      createdFolderParents.some((f) => f.name.includes("OAuth Auto Sync Bot") && f.parents[0] === "projects-folder-200"),
      "Project folder must be created inside Projects subfolder"
    );

    // 7. Disconnect clears connection cleanly
    const discRes = await api.post("/integrations/google-drive/disconnect", {}, { token: adminToken });
    assert.equal(discRes.status, 200);
    assert.equal(discRes.body.status.configured, false);
    assert.equal(discRes.body.status.connectedEmail, null);
  });
});
