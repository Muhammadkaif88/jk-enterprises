import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { setupTestEnv, startServer, client } from "./helpers.js";

setupTestEnv();
const { server, base } = await startServer();
const api = client(base);
let adminToken;

before(async () => {
  const login = await api.post("/auth/login", { email: "owner@jkcompy.local", password: "Admin-Test-Pass-1" });
  assert.equal(login.status, 200);
  adminToken = login.body.token;
});

after(() => server.close());

describe("projects hybrid storage (R2 + Google Drive link)", () => {
  it("saves and updates a valid https Google Drive link and rejects non-http(s) schemes", async () => {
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
});
