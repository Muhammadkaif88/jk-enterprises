# Changelog

## Phase 0 – Security foundation (branch `erp-upgrade`, NOT yet on `main`)

### Fixed
| Audit ref | Problem | Fix |
|---|---|---|
| S1 | API trusted `x-user-email` / `x-role` headers; the login token was never checked | Signed, expiring session tokens verified on every request. Identity and role come only from the user's own database record. All `/api` routes except login/register require a valid token. |
| S2 | Plain-text passwords | scrypt salted hashes. Existing plain-text passwords are converted to hashes on the first request after deploy (nobody is locked out; empty passwords are skipped). Passwords/hashes are never sent to the browser. |
| S4 | `/api/master-data` had no authorization | GET: any signed-in user. PUT: admin only, list values only. |
| S5 | `/api/admin/import` replaced everything unchecked | Admin only; backup is validated and must contain an approved admin. |
| S6 | A failed Supabase read fell back to local/seed data which could then be saved over the real data | No fallback when Supabase is configured. Reads may use the last real snapshot (header `X-Data-Stale: 1`); writes get HTTP 503. Saves only happen from state that was really loaded from Supabase. |
| S9 | Company-delete protection was only as strong as S1 | Now backed by real authentication. |
| S10 | Settings → Backup export / restore sent no credentials | Both now send the session token. |
| new | A manager could set their own role to `admin`, or reset the admin's password, via `PUT /api/team/:id` | Role, staff category, email, password, wage and company access can only be changed by an admin. Managers cannot edit admin accounts. |
| new | Staff moved to the recycle bin could still log in | Their token and login stop working immediately. |
| new | A non-admin with no company assigned could see all companies' data | Fails closed. |
| new | A failed cloud save still answered "success" | The request now fails with HTTP 500 and the unsaved change is discarded. |
| new | Seed admin password was the public string `admin` | Random password printed once in the server log, or `ADMIN_INITIAL_PASSWORD`. |

### Changed
* Qisa Cafe removed from the seed data, the reset script and the UI rules (owner decision). The reset script now seeds the same companies as the app (it was missing MalluTechneer). A Qisa Cafe that already exists in a live database is not touched automatically – remove it in Companies.
* Removed hardcoded bank account, IFSC, UPI ID, and phone details from seed companies in `server/src/data/store.js` and `server/src/resetDb.js` (owner decision). Existing live company records are unaffected.
* Fixed blank white-screen crash when clicking **+ New Invoice** in `BillingWorkspace.jsx` (React Rules of Hooks early return before `useState`/`useMemo`).
* Added the Edukkit A4 PDF invoice design (`client/src/invoicePdf.js` + `client/src/InvoiceSheetPreview.jsx`) matching the company's letterhead layout (royal blue ribbons, kit logo, `NO | DESCRIPTION | PRICE | QTY | TOTAL`, `SUB-TOTAL` / `Total`, `PAYMENT METHOD`, `THANK YOU FOR YOUR BUSINESS`), wired to Billing Dashboard, Invoices list, Invoice Builder (`Save & Download PDF` / `Preview PDF`), and `App.jsx`.
* Fixed `InvoiceBuilderWorkspace.jsx` double stock deduction / broken `/accounting` POST, defaulted line-item tax to `0%`, added a Company selector when viewing All Companies, and updated `server/src/routes/billing.js` to support `shipping` and skip finance/stock side effects on `Draft` invoices.
* Full 16-section UI alignment and design overhaul (`styles.css`, `App.jsx`, `InvoiceBuilderWorkspace.jsx`): fixed global input/button overrides using zero-specificity `:where()` and `width: auto` header buttons, fixed `.table-wrap` horizontal scrolling, fixed Invoice Builder 2-column grid overflow and summary panel overlap, fixed Tasks default view after admin login, and upgraded legacy forms/headers (Team, Idea Lab, Projects, Staff Tracking, Salary, Companies, 3D Orders, Accounting) to the unified modern ERP card/form/pill-tab standard — visually verified across all 16 sections in headless Chrome.
* Added JK Enterprises brand logo across sidebar, login screen, favicon, and PWA icon (`jk-logo.png`, `jk-icon.png`, `pwa_icon.png`).
* Added hybrid Google Drive link support alongside Cloudflare R2 direct uploads in Project Vault (`googleDriveUrl` validated server-side).
* Upgraded Tasks workflow: admin-controlled `canAssignTasks` delegation in Team Control (enforced server-side on `POST`/`DELETE /api/tasks` and admin-only in `PUT /api/team/:id`), step-by-step interactive Task Checklists with live progress bars (auto-moving `todo` → `in-progress` when an employee ticks a step), and live in-app Task Notifications & Reminders (topbar 🔔 count badge, Notification Center drawer, and dismissible in-page reminder banner).
* Full ERP alignment & modern UI consistency pass (`client/src/styles.css`, `client/src/App.jsx`): fixed global `input`/`select` overrides breaking topbar company switcher, toolbar filter dropdowns, search icon padding, inline DataTable edit cells, and `.table-wrap` horizontal clipping; removed `.btn-primary` vertical misalignment; fixed `.wide` / `.task-form-card` / `.project-form .form-row` 2-column grid alignment; upgraded legacy cards, tabs, tables, upload dropzones, and unlabeled forms in Team, Idea Lab, Staff Tracking, Projects, Tasks, Companies, and 3D Orders to the unified standard ERP design.

### Added
* Login / sign-up rate limiting (per server instance), email + password validation (min. 8 characters).
* `npm test` in `server/` – 101 automated tests (authentication, forged headers/tokens, roles,
  privilege escalation, removed accounts, import safety, every read endpoint, Supabase failure
  simulation). The security tests were mutation-checked: deliberately breaking the signature check,
  the team guard, the master-data lock and the Supabase fallback each made tests fail.

* `scripts/live-check.mjs` – read-only check of a deployed site (see EDUKKIT_DEPLOYMENT_GUIDE.md).

### Environment variables
| Variable | Required | Purpose |
|---|---|---|
| `SESSION_SECRET` | Recommended (≥16 random characters) | Signs session tokens. If absent, a key is derived from `SUPABASE_SERVICE_ROLE_KEY`. Without either, production refuses to start auth. |
| `ADMIN_INITIAL_PASSWORD` | Optional | Password of the seed admin when the database is empty. |
| `REGISTER_RATE_LIMIT` | Optional | Sign-ups per IP per hour (default 10). |

### What happens when this is deployed
* **Everyone is logged out once** (old tokens are not valid) and must log in again.
* Existing passwords still work; they are converted to hashes on the first request. **This cannot be undone by rolling back the code** – see EDUKKIT_DEPLOYMENT_GUIDE.md (take an Export first).
* If you rotate the Supabase service-role key and have no `SESSION_SECRET`, everyone is logged out again.

### Known limitations (not done in Phase 0)
* **Not tested against a real Supabase project or in a browser** – tests use a local file store and a
  fake Supabase client that mimics only the calls this app makes. Test on a Vercel preview first.
* S7 (two people saving at the same moment can overwrite each other) is still open – fixed by the move to
  Postgres in Phase A. S8 (customers/payments/stock history only in browser storage) is still open.
* The login rate limiter is per server instance (serverless), so it slows guessing but is not a hard global limit.
* The 10-day recycle-bin cleanup uses a timer that does not run reliably on Vercel (Phase A: scheduled job).
* `GET /api/tasks` still returns all tasks of the user's company to every staff member (unchanged behaviour).
* CORS is still open to all origins (safe with bearer tokens, but should be restricted for production).
* Owner actions from the audit (repo private, rotate passwords/keys) are not code and are still required.
