import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";
import { __setDriveFetchForTests } from "../src/services/googleDrive.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
let adminToken;

const DRIVE_ENV_KEYS = [
  "GOOGLE_DRIVE_FOLDER_ID",
  "GOOGLE_DRIVE_CLIENT_ID",
  "GOOGLE_DRIVE_CLIENT_SECRET",
  "GOOGLE_DRIVE_REFRESH_TOKEN",
  "GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON"
];

function clearDriveEnv() {
  for (const k of DRIVE_ENV_KEYS) delete process.env[k];
  __setDriveFetchForTests(null);
}

before(async () => {
  clearDriveEnv();
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;
});

afterEach(() => clearDriveEnv());
after(() => server.close());

describe("projects hybrid storage (R2 + Google Drive auto-upload & link)", () => {
  it("reports drive-status as unconfigured by default and sanitizes manual Drive links", async () => {
    const status = await api.get("/projects/drive-status", { token: adminToken });
    assert.equal(status.status, 200);
    assert.equal(status.body.configured, false);

    const created = await api.post(
      "/projects",
      {
        companyId: 1,
        projectName: "ESP32 Line Follower",
        googleDriveUrl: "https://drive.google.com/drive/folders/abc123"
      },
      { token: adminToken }
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.googleDriveUrl, "https://drive.google.com/drive/folders/abc123");

    const updated = await api.put(
      `/projects/${created.body.id}`,
      { googleDriveUrl: "javascript:alert(1)" },
      { token: adminToken }
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.body.googleDriveUrl, "");
  });

  it("auto-creates a Google Drive folder and uploads project summary, code, and files when configured", async () => {
    process.env.GOOGLE_DRIVE_FOLDER_ID = "root-folder-123";
    process.env.GOOGLE_DRIVE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = "test-client-secret";
    process.env.GOOGLE_DRIVE_REFRESH_TOKEN = "test-refresh-token";

    const calls = [];
    let fileCounter = 0;
    __setDriveFetchForTests(async (url, opts) => {
      calls.push({ url, method: opts?.method });
      if (url.includes("oauth2.googleapis.com/token")) {
        return { ok: true, status: 200, json: async () => ({ access_token: "mock-access-token" }) };
      }
      if (url.includes("/drive/v3/files") && !url.includes("/upload/")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "proj-folder-999",
            webViewLink: "https://drive.google.com/drive/folders/proj-folder-999"
          })
        };
      }
      if (url.includes("/upload/drive/v3/files")) {
        fileCounter += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: `file-${fileCounter}`,
            webViewLink: `https://drive.google.com/file/d/file-${fileCounter}/view`
          })
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const status = await api.get("/projects/drive-status", { token: adminToken });
    assert.equal(status.body.configured, true);
    assert.equal(status.body.mode, "oauth2");

    const created = await api.post(
      "/projects",
      {
        companyId: 1,
        projectName: "Smart Irrigation Robot",
        projectDetails: "Automated moisture sensor controller",
        projectCode: "void setup() {}",
        usedComponents: ["ESP32", "Pump"],
        circuitAttachments: [
          { name: "schematic.png", type: "image/png", dataUrl: "data:image/png;base64,iVBORw0KGgo=" }
        ],
        projectFiles: [
          { name: "report.pdf", type: "application/pdf", dataUrl: "data:application/pdf;base64,JVBERi0x" }
        ]
      },
      { token: adminToken }
    );

    assert.equal(created.status, 201);
    assert.equal(created.body.driveFolderId, "proj-folder-999");
    assert.equal(created.body.googleDriveUrl, "https://drive.google.com/drive/folders/proj-folder-999");
    assert.ok(created.body.driveSyncedAt);
    assert.equal(created.body.driveSyncError, "");
    // 4 uploads: project-summary.txt + project-code.txt + schematic.png + report.pdf
    assert.equal(fileCounter, 4);
    assert.equal(created.body.circuitAttachments[0].driveUrl, "https://drive.google.com/file/d/file-3/view");
    assert.equal(created.body.projectFiles[0].driveUrl, "https://drive.google.com/file/d/file-4/view");
  });

  it("still saves the project if Google Drive is temporarily unreachable", async () => {
    process.env.GOOGLE_DRIVE_FOLDER_ID = "root-folder-123";
    process.env.GOOGLE_DRIVE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = "test-client-secret";
    process.env.GOOGLE_DRIVE_REFRESH_TOKEN = "test-refresh-token";

    __setDriveFetchForTests(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "temporarily_unavailable" })
    }));

    const created = await api.post(
      "/projects",
      { companyId: 1, projectName: "Offline Resilient Project" },
      { token: adminToken }
    );

    assert.equal(created.status, 201);
    assert.equal(created.body.projectName, "Offline Resilient Project");
    assert.ok(created.body.driveSyncError);
  });
});
