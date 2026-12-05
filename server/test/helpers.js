import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Must run BEFORE the app is imported: isolated data dir, known admin password, no cloud DB.
export function setupTestEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "erms-test-"));
  process.env.ERMS_DATA_DIR = dir;
  process.env.ADMIN_INITIAL_PASSWORD = "Admin-Test-Pass-1";
  process.env.REGISTER_RATE_LIMIT = "1000"; // tests create many accounts from one IP
  process.env.VERCEL = "1"; // stops index.js from calling app.listen itself
  process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef";
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  return dir;
}

export async function startServer() {
  const { default: app } = await import("../src/index.js");
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  return { server, base };
}

export function client(base) {
  async function call(method, url, { token, body, headers = {} } = {}) {
    const response = await fetch(base + url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let json = null;
    const text = await response.text();
    try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: response.status, body: json };
  }
  return {
    call,
    get: (u, o) => call("GET", u, o),
    post: (u, body, o = {}) => call("POST", u, { ...o, body }),
    put: (u, body, o = {}) => call("PUT", u, { ...o, body }),
    del: (u, o) => call("DELETE", u, o)
  };
}
