#!/usr/bin/env node
// Read-only health & security check for a DEPLOYED copy of the ERP (preview or production).
// It never creates, edits or deletes data. Credentials are read from environment variables so
// they never need to be typed into a chat or saved in a file.
//
//   BASE_URL=https://your-site.vercel.app ADMIN_EMAIL=you@x.com ADMIN_PASSWORD='...' node scripts/live-check.mjs
//
// Optional:
//   TECH_EMAIL / TECH_PASSWORD   an ordinary (non-admin) staff login -> also checks that admin routes are refused
//   VERCEL_PROTECTION_BYPASS     Vercel "Protection Bypass for Automation" secret, if previews are password-protected

const BASE = (process.env.BASE_URL || "").replace(/\/+$/, "");
const { ADMIN_EMAIL, ADMIN_PASSWORD, TECH_EMAIL, TECH_PASSWORD, VERCEL_PROTECTION_BYPASS } = process.env;

if (!BASE || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set BASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD (see the comment at the top of this file).");
  process.exit(2);
}

let failures = 0;
let vercelWallHit = false;

function report(ok, label, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "  PASS" : "  FAIL"}  ${label}${detail ? `  -> ${detail}` : ""}`);
}

async function call(method, path, { token, body, headers = {} } = {}) {
  const response = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(VERCEL_PROTECTION_BYPASS ? { "x-vercel-protection-bypass": VERCEL_PROTECTION_BYPASS } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (json === null && /vercel/i.test(text) && [401, 403].includes(response.status)) {
    vercelWallHit = true; // Vercel's own protection page, not our API
  }
  return { status: response.status, json, text };
}

async function main() {
  console.log(`\nChecking ${BASE}\n`);

  console.log("1. Basic availability");
  const health = await call("GET", "/health");
  report(health.status === 200, "GET /api/health is reachable", `HTTP ${health.status}`);
  if (health.status !== 200) {
    console.log(vercelWallHit
      ? "\n  Vercel Deployment Protection is blocking this URL. Open the preview in your browser while logged in to\n  Vercel, or set VERCEL_PROTECTION_BYPASS (Project -> Settings -> Deployment Protection).\n"
      : "\n  The site did not answer correctly - check the URL and the Vercel deployment status.\n");
    process.exit(1);
  }

  console.log("\n2. Nothing is reachable without a login");
  for (const [method, path] of [["GET", "/companies"], ["GET", "/team"], ["GET", "/finance"], ["GET", "/master-data"], ["PUT", "/master-data"], ["GET", "/admin/export"], ["POST", "/admin/import"]]) {
    const res = await call(method, path, { body: method === "GET" ? undefined : {} });
    report(res.status === 401, `${method} /api${path} without a token is refused`, `HTTP ${res.status}`);
  }

  console.log("\n3. Forged identities are rejected");
  const forged = await call("GET", "/companies", { headers: { "x-user-email": ADMIN_EMAIL, "x-role": "admin" } });
  report(forged.status === 401, "admin email + x-role header WITHOUT a token is refused", `HTTP ${forged.status}`);
  const fake = await call("GET", "/companies", { token: "fake-jwt-for-1" });
  report(fake.status === 401, "an invented token is refused", `HTTP ${fake.status}`);

  console.log("\n4. Login");
  const wrong = await call("POST", "/auth/login", { body: { email: ADMIN_EMAIL, password: `${ADMIN_PASSWORD}-wrong` } });
  report(wrong.status === 401, "a wrong password is refused", `HTTP ${wrong.status}`);
  const login = await call("POST", "/auth/login", { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  report(login.status === 200 && Boolean(login.json?.token), "admin can log in", `HTTP ${login.status}${login.json?.message ? ` (${login.json.message})` : ""}`);
  if (login.status !== 200) {
    console.log("\n  Cannot continue without a working admin login.\n");
    process.exit(1);
  }
  report(!/password|scrypt\$/i.test(JSON.stringify(login.json)), "login response contains no password data");
  const adminToken = login.json.token;

  console.log("\n5. Admin can read every part of the app (read-only)");
  for (const path of ["/companies", "/overview", "/inventory", "/finance", "/finance/summary", "/billing", "/investments", "/projects", "/notes", "/team", "/tasks", "/salaries", "/recycle-bin", "/revenue-summary", "/print-orders", "/master-data"]) {
    const res = await call("GET", path, { token: adminToken });
    report(res.status === 200, `GET /api${path}`, `HTTP ${res.status}`);
  }

  console.log("\n6. Stored passwords");
  const exported = await call("GET", "/admin/export", { token: adminToken });
  report(exported.status === 200, "backup export works", `HTTP ${exported.status}`);
  if (exported.json?.users) {
    const withPassword = exported.json.users.filter((u) => u.password);
    const plain = withPassword.filter((u) => !String(u.password).startsWith("scrypt$"));
    report(plain.length === 0, `no plain-text passwords stored (${withPassword.length} accounts checked)`, plain.length ? `${plain.length} still plain` : "");
  }

  if (TECH_EMAIL && TECH_PASSWORD) {
    console.log("\n7. An ordinary staff login cannot use admin functions");
    const tech = await call("POST", "/auth/login", { body: { email: TECH_EMAIL, password: TECH_PASSWORD } });
    report(tech.status === 200, "staff login works", `HTTP ${tech.status}`);
    if (tech.status === 200) {
      const forgedAdmin = { "x-role": "admin", "x-user-email": ADMIN_EMAIL };
      for (const [method, path] of [["POST", "/companies"], ["PUT", "/master-data"], ["POST", "/admin/import"], ["GET", "/admin/export"]]) {
        const res = await call(method, path, { token: tech.json.token, headers: forgedAdmin, body: method === "GET" ? undefined : {} });
        report(res.status === 403, `${method} /api${path} refused even when claiming to be admin`, `HTTP ${res.status}`);
      }
    }
  } else {
    console.log("\n7. (skipped) set TECH_EMAIL and TECH_PASSWORD to also test an ordinary staff account");
  }

  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  const reason = error?.cause?.code || error?.cause?.message || error?.message || String(error);
  console.error(`\nCould not reach ${BASE} (${reason}).`);
  console.error("Check the URL (it must start with https://), your internet connection, and that the deployment is finished.\n");
  process.exit(1);
});
