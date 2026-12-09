# EDUKKIT ERP – Upgrade Plan (Phase 1 Audit Result)

Status: **AUDIT COMPLETE – awaiting owner approval before any architectural change.**
Branch: `erp-upgrade` (nothing here is on `main` yet).
Method: static review of the whole repository at commit `6a9fe6e` plus a few local API runs
(done earlier for the Companies module). **Not done:** UI testing in a browser, anything against
the live site / live Supabase. Items marked *keyword-level* below mean "the word appears in the
code", not "the feature is complete and correct" – each must still be verified in the UI.

> Naming note: the spec calls the product "Edukkit ERP". The code base is a multi-company
> system called "JK Compy ERMS" hosting Edukkit, 3D.Objex and MalluTechneer.
> This plan keeps the existing multi-company structure.

---------------------------------------------------------------------------------------------------

## 0. Read this first – critical findings

These matter more than any new module. Several are exploitable **today**.

| # | Finding | Evidence | Severity |
|---|---------|----------|----------|
| S1 | **The API does not authenticate anyone.** The login "token" is the string `fake-jwt-for-<id>`; the server never checks it. Identity = the `x-user-email` request header, role = the `x-role` header, both chosen by the caller. Anyone who knows an approved user's email can call any `authorize()` route, and can claim any role. | `server/src/middleware/rbac.js` (`getRole`, `authorize`); `auth.js` login | **Critical** |
| S2 | **Passwords are stored and compared in plaintext.** A `hashPassword()` helper exists but is unused. | `auth.js` register/login | **Critical** |
| S3 | **The GitHub repo is publicly readable and its history contains real data:** an older `.erms-data/db.json` with 2 plaintext-password users and 4 companies' bank account numbers; the source seed has an admin `owner@jkcompy.local` with password `admin`. | anonymous `git ls-remote` works; history of `.erms-data/db.json` | **Critical** |
| S4 | `GET/PUT /api/master-data` have **no `authorize()` at all**, and the data-init middleware runs before routes, so they are open to any caller. | `server/src/routes/masterData.js` | **High** |
| S5 | `POST /api/admin/import` replaces the **entire database** with the uploaded JSON; it is protected only by S1. | `server/src/routes/admin.js` | **High** |
| S6 | **Possible data wipe on a Supabase read error.** If the read from Supabase fails, `initDb` falls back to the local file (on Vercel: empty `/tmp` → seed data). The next write then upserts that fallback state over the real Supabase row. | `store.js` `initDb` catch block + `saveDbToSupabase` | **High** |
| S7 | **Lost-update risk.** All business data is ONE JSON document (`erms_db`, row id=1). Every write re-uploads the whole document. Two people saving at nearly the same time, or two serverless instances with different in-memory caches, silently overwrite each other. | `store.js` `writeDb`, 2 s cache | **High** |
| S8 | **Customers, payments, invoice history, stock history and the "audit ledger" exist only in each user's browser `localStorage`.** They are not in Supabase, not shared between users/devices, lost if browser data is cleared, and the "audit ledger" can be edited by the user it is supposed to audit. | `CustomerManagementWorkspace`, `PaymentCollectionWorkspace`, `InvoiceBuilder/ListWorkspace`, `InventoryWorkspace` (keys `erp_customer_store_*`, `erp_payment_store_*`, `erp_inventory_stock_logs`) | **High** |
| S9 | `requireStoredAdmin` (added with the Companies module) checks the role stored on the user record found via `x-user-email`, so it is only as strong as S1: knowing the admin's email defeats it. It blocks a technician using their *own* email, nothing more. | `companies.js` | Note |
| S10 | Settings → Backup uses `window.open(/admin/export)`, which cannot send the required `x-user-email` header; per the code this request returns 401. (To verify in the UI.) | `SettingsWorkspace.jsx` | Medium |
| S11 | No automated tests exist anywhere in the repository. | no `*.test.*` files | Medium |

**Consequence for the spec:** the spec's central requirement (Phase 4: dynamic RBAC "enforced on
the backend, never trusting the client") cannot be satisfied on top of S1. Fixing S1–S2 is therefore
**Phase 0** and comes before every feature.

### Phase 0 status (update)
Implemented on branch `erp-upgrade`, see `EDUKKIT_CHANGELOG.md`:
**S1, S2, S4, S5, S6, S9, S10 fixed in code**, plus three issues found while fixing them (manager → admin
escalation via `PUT /team`, removed staff still able to log in, company scope not failing closed).
**Still open:** S3 (needs the owner: make repo private, rotate passwords/keys), S7 and S8 (Phase A),
S11 (backend security tests now exist; no frontend tests yet).
Verification so far: automated tests + local run only; not yet exercised against real Supabase or in a browser.

---------------------------------------------------------------------------------------------------

## 1. Existing architecture

* **Frontend:** React 18 + Vite, single large `client/src/App.jsx` (~4,200 lines) plus 11 workspace
  components (and search/notification/recycle-bin helpers), plain CSS (`styles.css`, ~5,000 lines), small `components/ui` kit, PWA `sw.js`.
* **Backend:** Node + Express (ES modules), 18 route files, 86 endpoint declarations, `compression`, `cors`.
* **Hosting:** Vercel; `api/index.js` wraps the Express app as one serverless function
  (`vercel.json` rewrites `/api/*`).
* **Storage:**
  * Supabase table `erms_db` – single row `id=1`, column `data` (JSON of the whole application).
  * Local file `.erms-data/db.json` (+ backup) as a mirror / fallback.
  * Cloudflare R2 for uploaded files (base64 attachments are uploaded on write if R2 is configured;
    otherwise they stay inside the JSON).
  * Browser `localStorage` for customers, payments, invoice history, stock log (S8).
* **Auth:** email + plaintext password, admin approval of new accounts, `x-user-email`/`x-role`
  headers (S1).
* **Authorization model:** 8 fixed role levels (`investor 0.5 … admin 3`), `authorize(minRole)` per
  route, plus special cases for staff categories (Accountant, Account Staff). Section visibility in
  the UI is a hard-coded map `sectionAccessByRole` in `App.jsx`.
* **Multi-company:** `companyId` on records, `companyScope.js` filters by the caller's company;
  `normalizeDb` re-assigns records of unknown companies to the first company (this is why the
  Companies module refuses to delete a company that still has data).
* **Realtime:** polling every 30 s (SSE was removed – incompatible with serverless).
* **Recycle bin:** soft delete (`isDeleted`, `deletedAt`) + purge after a hard-coded 10 days;
  purge runs on a `setInterval`, which does **not** run reliably on serverless.

### Data collections (the "schema")
`companies, staff, users, inventory, finance, projects, notes (Idea Lab), attendanceLogs,
doubtClearance, complaints, tasks, billing, investments, investorTransactions, salaries,
printOrders, masterData` – all arrays/objects inside the one JSON document, no foreign keys, no
constraints, ids generated by `max(id)+1`.
`docs/schema.sql` describes an old relational design that **is not used** by the running app.

---------------------------------------------------------------------------------------------------

## 2. Existing modules – verified status

Legend: **Server** = persisted in Supabase JSON; **Browser** = localStorage only (S8);
*keyword-level* = word found in code, completeness unverified.

| Module (spec §) | Status from code review |
|---|---|
| Components / Inventory (1) | Server: items, supplier, cost, low-stock threshold (keyword). **Stock history is browser-only (last 200 entries)**; no server stock-movement ledger. |
| Accounting (2) | Server: finance entries with category and payment method (keyword). No cash/bank account separation found. |
| Billing (3) | Server: `billing` + finance link; print/PDF exists (keyword). Customer data and payment collection UI are browser-only. **"Partially paid" status not found in server code.** |
| Projects / Vault (4) | Server: projects, links, attachments (keyword). **No version history found.** |
| Idea Lab (5) | Server: ideas and idea→project conversion (keyword). No approval workflow found. |
| Team (6) | Server: staff, user approval, role set/remove-admin. **No deactivate/disable user found**; only delete via recycle bin. |
| Staff Tracking (7) | Server: attendance, doubts, complaints. |
| Salary (8) | Server: attendance-based payroll, bonus/deduction, approve, pay, manual extra/bonus/advance (added by us), payslip (keyword). |
| Tasks (9) | Server: weekly tasks, priority (keyword). **No comments found.** |
| Revenue (10) | Server: monthly income vs expense (added by us) + Revenue workspace. |
| Investment (11) | Server: investors, transactions, valuation. **No investor documents found.** |
| 3D Orders (12) | Server: orders, status, invoice print, alerts (added by us). |
| Companies (13) | Server: add/edit/archive/restore/guarded delete (added by us, on branch). |
| Deleted Items (14) | Server: soft delete + restore; **retention is hard-coded**, not configurable. |
| Settings (spec Phase 4E) | A Settings screen exists (company profile, master data, backup, users tabs). Master data is open to everyone (S4). No role editor, no permission matrix, no module toggles. |
| Audit log (Phase 5.3) | **None on the server.** UI "ledger" is browser-only and editable (S8). |

## 3. Spec modules that do not exist yet
Keyword search found **nothing** for: Workshops, Courses/Students, Service & Maintenance, Purchase
Orders, Manufacturing/Assembly, Sales leads & pipeline, Product catalogue, Asset management,
Document management, certificates, approval workflows, configurable roles/permissions,
server-side audit log, scheduled backups with history. Quotations: *keyword-level only* inside the
Billing workspace. Supplier and BOM data exist in a basic form (inventory/projects). CRM exists
only as the browser-only customer screen.

---------------------------------------------------------------------------------------------------

## 4. Target architecture

### 4.1 Database – move from "one JSON document" to relational Postgres (Supabase)
The spec asks for transaction-safe stock/payment updates, strict company isolation, audit logs and
foreign keys. A single JSON blob cannot provide these (S6, S7). The owner already runs Supabase
(= Postgres), so no new vendor is needed.

* New tables with `company_id`, `created_at/updated_at`, `created_by/updated_by`, `deleted_at` where
  appropriate; real foreign keys; indexes on search/report fields; money as `numeric(12,2)`.
* Stock and payments changed only inside DB transactions (`stock_movements`, `payments` are
  append-only ledgers; balances are derived, never hand-edited).
* Server talks to Postgres with the service key; the browser never talks to the DB directly.
  Row Level Security stays **enabled with no public policies** as defence in depth.
* **Migration is incremental ("strangler"):** introduce a data-access layer; migrate collections
  group by group; the JSON document stays the source of truth for a collection until it is migrated
  and verified. Each migration step is a script that is re-runnable and reports row counts before
  and after. No collection is switched without a verified count/sum match.

### 4.2 Authentication (Phase 0)
* Passwords hashed with `scrypt` (Node built-in, no new dependency) with per-user salt; existing
  plaintext passwords upgraded transparently at next login (verify plaintext, store hash).
* Real signed session tokens (HMAC-signed, expiring, secret in an environment variable) issued at
  login and **verified on every request**; identity comes from the token, never from headers.
  `x-role` / `x-user-email` are ignored by the server.
* Login rate limiting; admin can force a password reset; seed admin password removed.

### 4.3 Authorization (RBAC) – Phase A
Tables: `modules`, `roles`, `role_permissions(role, module, action)`, `user_roles`,
`user_permission_overrides(user, module, action, effect allow|deny)`, `departments`.
Actions: `view, create, edit, delete, approve, export, print, assign, manage_settings`.

**Precedence (highest wins):**
1. Super Admin is not restricted by module permissions (still audited, destructive actions ask for
   confirmation).
2. Explicit **user deny** – never overridden by anything below.
3. Explicit **user allow**.
4. Union of **role** grants (a user may hold several roles).
5. Default **deny**.

Then narrowing rules apply on top of an allow: **company scope** (user's companies only),
**ownership/assignment** (e.g. "own/assigned records only"), **module enabled** flag.
One server function `can(user, module, action, record?)` is the only place that decides; every
route calls it. The frontend receives the user's effective permission list from the server and
only uses it to hide/disable UI – it is never the enforcement.
Existing roles map onto seeded default roles so current users keep their access on day one.

### 4.4 Cross-cutting services
`audit_log` (append-only, written by the server, no update/delete API), `activity timeline` view
over it, `notifications`, `approvals` (configurable thresholds/approvers), `settings` and
`custom lists` (categories, statuses, payment methods…), `attachments/comments`,
`backups` (history table + verified restore test), configurable recycle-bin retention with a
scheduled job (Vercel Cron) instead of `setInterval`.

---------------------------------------------------------------------------------------------------

## 5. Phases (maps to the spec's A–F, with a new Phase 0)

| Phase | Content | Needs from owner |
|---|---|---|
| **0 – Security emergency** | S1–S6 fixes on the existing JSON store: password hashing, signed tokens, stop trusting headers, lock `master-data`, protect import, guard against the fallback-overwrite (S6), safer concurrent writes. Remove seed password. | Rotate secrets, make repo private, set `SESSION_SECRET` in Vercel, staging Supabase project |
| **A – Foundation** | Postgres schema for identity/RBAC/audit/settings; migrate users, roles, companies; permission matrix UI; user overrides; settings screens; audit log; configurable recycle bin; backups; move browser-only data (S8) to the server with a one-time import from each browser. | Export browser data first; approve schema |
| **B – Business** | CRM (server-side), leads/pipeline, quotations, billing/payment integration (fix partial payments), PDF. | UI review |
| **C – Inventory & products** | Products, suppliers, purchase workflow, stock movements, BOM, manufacturing. | Sample BOMs/products |
| **D – Education & projects** | Workshops, courses, students, service tickets, project integration. | Real workflows |
| **E – Finance & HR** | Cash flow, P&L, receivable/payable, assets, HR/salary improvements. | Accountant review |
| **F – Integration** | Notifications, dashboards, document management, multi-company isolation tests, final QA. | UAT |

Rules for every phase: backend + frontend + migration + permission checks + tests before it is
called complete; docs updated; nothing merged to `main` without owner testing on staging.

---------------------------------------------------------------------------------------------------

## 6. Risks and migration plan

| Risk | Mitigation |
|---|---|
| Live data loss during migration | Full export before every step; migration scripts are idempotent and verify counts/totals; JSON stays authoritative until verified; branch + staging first. |
| Locking users out (Phase 0 auth change) | Plaintext→hash upgrade at login; keep one admin recovery path documented; roll out on staging first. |
| Browser-only data lost (S8) | Build an export/import step per browser **before** changing those screens; owner must export from every device that holds real customer/payment data. |
| Live site used against test data | Staging uses a **separate Supabase project**; Vercel Preview env gets only staging keys. |
| Large `App.jsx` conflicts | New modules live in new files; `App.jsx` gets only routing/wiring changes. |
| Compliance (financial records) | Soft-delete + archive only; records referenced by invoices/payments are never hard-deleted. |
| Scope | Spec is very large; phases are delivered and tested one by one; "complete" only after backend/frontend/DB/permission checks pass. |

## 7. Immediate owner actions (independent of this plan)
1. Make the GitHub repo **private** (Settings → General → Danger Zone → Change visibility).
2. Treat all passwords that were ever in `.erms-data/db.json` and the seed (`admin`) as compromised:
   change them; assume the 4 companies' bank details were exposed.
3. Rotate the Supabase service-role key and the Cloudflare R2 keys that were pasted into chats.
4. Export current data (Admin export) and, on every device that entered customers/payments,
   export the browser data (a helper will be provided in Phase A) – do not clear browser data yet.
5. Create a second Supabase project for staging; protect `main` (require pull request).

## 8. Open decisions for the owner
* Approve moving business data from the JSON document to relational Postgres (recommended).
* Keep the multi-company model as is (Edukkit + 3D.Objex + MalluTechneer …) – assumed yes.
* Qisa Cafe: **decided – not needed.** Removed from the seed data and UI rules. An existing Qisa Cafe in the live database is removed by the admin in Companies (archive it, or delete it once it holds no data).
* Which new modules matter first (spec order is B→F, but Edukkit's own priorities may differ).
