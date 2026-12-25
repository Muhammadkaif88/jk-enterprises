# EDUKKIT ERP – Session Progress & Resume Notes

**Last updated:** 2026-12-16  
**Production (`main`):** PR #1 merged `erp-upgrade` → `main` (includes up to commit `2bfc3d2`) — **LIVE** on `https://jk-enterprises-client-v8pa.vercel.app/`  
**Work branch (`erp-upgrade`):** Clean working tree (keep `erp-upgrade` for all future Stage 2+ development; never push directly to `main`).

---

## 1. Completed & Merged to Production (`main`)

### Security & Infrastructure (Phase 0 + Staging)
- Signed 7-day HMAC session tokens, `scrypt` hashed passwords (automatic legacy migration), locked-down routes, manager→admin escalation fix, soft-deleted staff login lock, backup validation (`server/src/security/*`).
- Staging Supabase (`erms-staging`) + Vercel Preview/Production env separation + `SESSION_SECRET` + `GOOGLE_DRIVE_CLIENT_ID` & `GOOGLE_DRIVE_CLIENT_SECRET` configured on both Preview & Production.
- Seed data hygiene: removed hardcoded bank/UPI/phone details from `seedData`.

### Billing, UI Polish & Branding
- Fixed `+ New Invoice` blank screen, double stock deduction, Draft invoice side effects, shipping & tax defaults.
- Official trimmed **EDUKKIT** gradient logo (`40mm × 31mm` / `114px × 90px` + auto-trim on upload + **Reset to Default Logo** button) & exact reference A4 invoice PDF layout (`SUB-TOTAL`, `DISCOUNT`, `Total`, `PAYMENT METHOD` fields).
- Modernized component search dropdown (`.product-search-dropdown-menu`) in Invoice Builder, JK Enterprises logo in sidebar/login/PWA, and full 16-section alignment & card/form polish.

### Tasks, Attendance & Google Drive Cloud Integration
- **Tasks:** Admin-delegated `canAssignTasks`, interactive step checklists with progress bars, notification bell badge & reminders.
- **Staff Tracking → Attendance:** Added **Monthly Attendance Summary & Total Worked Hours** (`GET /api/staff-tracking/monthly-report`), Payable Units (`Full=1`, `3/4=0.75`, `Half=0.5`), technician privacy scope, and **Export Monthly CSV**.
- **Google Drive Integration:** Interactive Gmail OAuth2 connect / switch / disconnect in **Settings → Backup & Restore**, automatic **`Edukkit ERP`** (`Projects`, `Backups`) folder creation, 1-click cloud database JSON backup, Project Vault auto-sync, and encrypted refresh tokens stripped from all API/export responses.

### Stage 1 / Phase A Foundation (Commit `0670b96`)
- Created `server/sql/001_phase_a_foundation.sql` (19 RLS-enabled Postgres tables) and `scripts/migrate-phase-a.mjs` (not yet executed on Supabase — ready when switching collections to Postgres tables).
- Built Dynamic RBAC (`server/src/security/permissions.js`, `/api/rbac/*`), append-only Audit Logs (`auditLog.js`), User Activate/Deactivate, Company Module Toggles, System Preferences (configurable Recycle Bin retention + `POST /api/cron/purge-recycle-bin`), and Verified Backup History (`SHA-256`).
- Moved browser-only data (`S8`: Customers, Payments, Stock Movements, Accounting Ledger) to server APIs (`/api/customers`, `/api/payments`, `/api/stock-movements`, `/api/accounting-ledger`) with optimistic concurrency (`409`) and the **Migrate Browser Data to Server** tool in Settings.
- Verified after final code edit (`2bfc3d2`): `cd client && npx vite build` clean (`4.17s`), `cd server && npm test` **124 / 124 passed** across 24 suites (`0` failed).

---

## 2. Tomorrow's Checklist (Live Site Setup & Next Phase)

### A. Live Site Setup (`https://jk-enterprises-client-v8pa.vercel.app/`)
1. **Log in as Admin** on the live URL (one-time re-login expected with new session tokens).
2. **Settings → Company Profile (Edukkit):**
   - Click **`↺ Reset to Default Logo`** if an older padded icon shows.
   - Verify & save `Address`, `City`, `State`, `PIN Code`, `Bank Name`, `Account Number`, `IFSC`, `UPI ID`, `Email`.
3. **Settings → Backup & Restore:**
   - Click **`🔗 Connect Google Drive`**, choose your Gmail, allow Drive access, then test **`☁️ Backup to Google Drive Now`**.
   - Click **`⬆️ Migrate Browser Data to Server`** on any device that has older `localStorage` customers/payments/stock logs.
4. **Companies screen:** Delete or Archive `Qisa Cafe` if present.
5. **Security Cleanup (GitHub & Keys):**
   - Make `Muhammadkaif88/jk-enterprises` **Private** in GitHub Settings → General → Danger Zone.
   - Add PR ruleset on `main`; change passwords of any accounts from earlier public git history and confirm Supabase/R2/Production `SESSION_SECRET` keys are rotated.
6. *(Optional later)* Run `server/sql/001_phase_a_foundation.sql` in Supabase SQL Editor and test `scripts/migrate-phase-a.mjs --dry-run`.

### B. Next Build Plan (Local `erp-upgrade`, after 1–2 months live run or whenever ready)
- **Completed Locally on `erp-upgrade` (Not yet pushed to GitHub / Vercel):**
  - **Capital & Loans (`Investments & Liabilities`):** Upgraded `Investment` into `Capital & Loans` ([`client/src/CapitalLoansWorkspace.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/CapitalLoansWorkspace.jsx), [`server/src/routes/loans.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/routes/loans.js), [`server/src/services/loanCalculations.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/services/loanCalculations.js), [`server/sql/002_company_loans.sql`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/sql/002_company_loans.sql)).
  - Includes 3 tabs (`Owner / Investor Capital`, `Bank & Financial Loans`, `Hand Loans / Kadam`), 4 summary KPIs (`Total Owner Investment`, `Total Active Loans / Kadam`, `Total Repaid`, `Pending Liability`), Pay/Repay with principal+interest split, status tracking (`Active`, `Partially Paid`, `Overdue`, `Closed`), P&L vs Cash Flow isolation (`liability_in`/`liability_out` vs `expense` `Loan Interest`), and Investor Profit Share Protection (`operatingNetProfit - monthlyEmiCommitment`).
  - Also fixed `GET /api/recycle-bin` filtering when `companyId === "all"` ([`server/src/routes/recycleBin.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/routes/recycleBin.js)).
  - **Loan Payment Ending & EMI Date Notifications + Alert Setup:** Added configurable alert engine (`computeLoanAlerts`, `GET /api/loans/alerts`, `PUT /api/loans/alert-settings`), per-loan `alertEnabled` / `alertDaysBefore` settings, automatic EMI alert clearing once current month's repayment is recorded, urgent alert strip with 1-click Pay/Repay in `Capital & Loans`, topbar reminder banner, and `NotificationCenterDrawer` integration ([`NotificationCenterDrawer.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/NotificationCenterDrawer.jsx)).
  - **RFID Attendance Hardware & Unified Manual/RFID Flow:** Added ESP32 + RC522 webhook (`POST /api/staff-tracking/rfid/scan`) authenticated by SHA-256 hashed scanner keys (`POST /api/staff-tracking/rfid/devices`), unique staff card UID mapping (`PUT /api/staff-tracking/rfid/assign` + Team column), auto Check-In / Anti-Bounce Cooldown (`15m`) / Check-Out + Late Grace (`9:30 AM` IST) + Last-Scan-Wins Checkout + Missing Checkout indicator, in-app tap simulator, and ready-to-flash Arduino sketch ([`RfidAttendanceWorkspace.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/RfidAttendanceWorkspace.jsx), [`edukkit_rfid_attendance.ino`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/firmware/edukkit_rfid_attendance.ino), [`rfidAttendance.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/services/rfidAttendance.js)).
  - **100% Admin-Controlled Dynamic RBAC & Delegatable `rfid` Module:** Replaced hardcoded `authorize(...)` checks across all remaining backend routes (`inventory`, `finance`, `billing`, `projects`, `notes`, `tasks`, `staffTracking`, `team`, `salary`, `investments`, `loans`, `printOrders`, `overview`, `revenueSummary`, `recycleBin`) with `requirePermission(moduleKey, action)`, added dedicated `rfid` (`RFID & Scanner Control`) module granted **only to Admin/Super Admin by default** (so Admin can later delegate via Roles/Overrides if desired), fixed legacy fallback when clearing roles (`hasExplicitRoles` + `Clear All Roles` button in [`UserRolePermissionsWorkspace.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/settings/UserRolePermissionsWorkspace.jsx)), fixed `App.jsx` sidebar/buttons & `403`-safe refresh without hardcoded role fallback, and added `iatMs` session-revocation precision ([`session.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/security/session.js)).
  - **Role-Scoped Task Lifecycle & Financial/Loan Notifications:** Added task audit timestamps (`assignedAt`, `submittedAt`, `submittedBy`, `completedAt`, `approvedAt`, `approvedBy` in [`tasks.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/routes/tasks.js)), extracted pure alert helpers ([`notificationHelpers.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/notificationHelpers.js)) & [`NotificationCenterDrawer.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/NotificationCenterDrawer.jsx) so staff receive Assigned/Due/Overdue/Approved/Completed alerts while Managers/Admins receive Review & Completed alerts; enforced RBAC backfill (`rbacSeedVersion = 2` in [`permissions.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/security/permissions.js)) and UI scoping so Company Loan, EMI, Pending Invoice, Pending Salary, and 3D Order Balance alerts go to **Admin, Manager, and Accountant only** (strictly hidden & `403`-blocked from ordinary staff).
  - **Time & Hours-Based Automated Payroll (`Staff Salary`):** Upgraded [`salary.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/routes/salary.js), [`attendanceStatus.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/services/attendanceStatus.js), [`team.js`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/server/src/routes/team.js), and [`App.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/App.jsx):
    - Fixed `POST /api/salaries/calculate` failure when `companyId === "all"`, month/year date-prefix matching, stale `finalAmount` on re-sync, post-login `apiSafe` crash, and 30-second stale month polling (`salaryPeriodRef`).
    - Added **Pay Calculation Mode** (`Hours Worked (Time-Based)` vs `Days Worked (Unit-Based)`), `Std Hrs / Day`, optional staff `hourlyRate` (auto `dailyWage / stdHours` fallback), `totalWorkedHours` / `totalWorkedDuration` (`17h 30m`) + `daysPresent` display on every Salary & Pay Slip card, 4-column Period Summary strip, **Staff Search + Quick Select Staff + Payment Status filter**, Bonus/Deduction → Approve → Mark as Paid → Finance Expense logging.
  - **Global UI Modernization (Rounded Dropdowns, Standard SVG Icons, List-First Modals & Solid White Cards):**
    - Built [`GlobalSelectEnhancer.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/GlobalSelectEnhancer.jsx) (mounted in [`main.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/main.jsx)) replacing every native square OS `<select>` popup app-wide with rounded floating menus (`14px` radius, soft shadow, `✓` selected pill, built-in search for 10+ options, full React & `FormData` compatibility).
    - Built [`ErpIcon.jsx`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/components/ErpIcon.jsx) and replaced all colorful 3D OS emojis across 24 frontend files with crisp monochrome Lucide-style stroke SVG icons.
    - Refactored **Team Control**, **Project Vault**, and **Idea Lab** to display lists first on top with sleek top-right action buttons (`+ Add Staff`, `+ Create Project`, `+ Create New Idea`) opening solid white centered modals.
    - Fixed all previously transparent modals (`.modal-box`, `.small-modal`, `.category-dialog`, `.close-modal-btn`, `.cancel-row-btn`, `--panel-glass: #ffffff` in [`styles.css`](file:///c:/Users/MUHAMMED%20KAIF/Documents/jk-enterprises/client/src/styles.css)) so every modal matches the solid white rounded card design.
  - Verified: `cd client && npx vite build` clean, `cd server && npm test` **137 / 137 passed** (`28` suites, `0` failed), plus live Chrome DevTools visual verification across Billing, Invoice Builder, Settings, Staff Salary, Team, Projects, Idea Lab, and Overview (`0` console errors, `0` failed requests).
- **Stage 2 — Hub 1 (`CRM & Production`):**
  1. Leads & Sales Pipeline
  2. Quotations & Proposals (PDF export + convert approved quote → Invoice)
  3. Product Catalogue & BOM (Bill of Materials)
  4. Purchase Orders (Request → Approval → PO → Goods Received → Inventory Stock IN)
  5. Manufacturing Batch & Material Shortage Calculator
- **Stage 3 — Hub 2 (`Workshops, Academy & Support`):** School/College Workshops, Courses & Students, Service & Maintenance Tickets.
- **Stage 4:** Email Templates (server SMTP/Resend dispatch) + Financial Reports (Cash Flow, P&L).
