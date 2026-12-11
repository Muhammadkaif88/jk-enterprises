# EDUKKIT ERP – Session Progress & Resume Notes

**Last updated:** 2026-12-12  
**Active branch:** `erp-upgrade` (live production is still `main` at `6a9fe6e`; never push directly to `main`).

---

## 1. Completed So Far

### Code & Docs (on local `erp-upgrade`)
- Synced `erp-upgrade` with GitHub (`b5bd6f8`) and verified full Phase 0 + Qisa Cafe removal.
- Removed hardcoded bank account, IFSC, UPI ID, and phone details from `seedData` in `server/src/data/store.js` and `server/src/resetDb.js`, with regression test in `server/test/security.test.js` (`f516c87`).
- Verified locally: **103 / 103** server tests pass (`cd server && npm test`) and clean Vite build (`cd client && npx vite build`).
- Read the full **EDUKKIT ERP – COMPLETE COMPANY MANAGEMENT SYSTEM UPGRADE** specification and drafted **[EDUKKIT_PHASE_A_DESIGN.md](EDUKKIT_PHASE_A_DESIGN.md)** (`59e6785`) covering 19 Postgres tables, Dynamic RBAC, append-only Audit Log, Settings/Retention/Backups, S7/S8 fixes, migration order, and rollback plan (awaiting owner approval).
- Updated `EDUKKIT_DEPLOYMENT_GUIDE.md` with verified `erms_db` schema (`id integer`, `data jsonb`) and `grant all on table public.erms_db to service_role;`.

### Infrastructure & Staging (Vercel + Supabase)
- Separated all 7 existing live Vercel Environment Variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, 5 `CLOUDFLARE_R2_*`) to **Production only** (removed from Preview so Preview never touches live data).
- Added `SESSION_SECRET` to both **Production** and **Preview** in Vercel.
- Verified live Supabase (`erms3-backend`) `erms_db` table columns: `id (integer)`, `data (jsonb)`.
- Created staging Supabase project **`erms-staging`**, created `public.erms_db` with RLS enabled and `grant all on table public.erms_db to service_role;`.
- Added `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `ADMIN_INITIAL_PASSWORD` for `erms-staging` to Vercel **Preview only**.
- Redeployed `erp-upgrade` Preview (`https://jk-enterprises-client-v8pa-git-erp-upgrade-jabir-s-projects2.vercel.app`) — **Ready**, and **admin login (`owner@jkcompy.local`) succeeded on real staging Supabase!**

---

## 2. Exact Next Steps (Resume Here Tomorrow)

### A. Finish Phase 0 Preview Verification
1. **Get Vercel Protection Bypass Secret** (to fix `HTTP 401` on `/api/health` from terminal):
   - Vercel → Project → **Settings → Deployment Protection → Protection Bypass for Automation → Add Secret** → copy secret.
2. **Run read-only `live-check.mjs` from PowerShell:**
   ```powershell
   cd "C:\Users\MUHAMMED KAIF\Documents\jk-enterprises"
   $env:VERCEL_PROTECTION_BYPASS="YOUR_BYPASS_SECRET"; $env:BASE_URL="https://jk-enterprises-client-v8pa-git-erp-upgrade-jabir-s-projects2.vercel.app"; $env:ADMIN_EMAIL="owner@jkcompy.local"; $env:ADMIN_PASSWORD="YOUR_STAGING_PASSWORD"; node scripts/live-check.mjs
   ```
   Confirm final line: **`ALL CHECKS PASSED`**.
3. **Quick manual check in browser on Preview URL:**
   - Settings → Backup → Export downloads a JSON file.
   - Companies: verify Edukkit, 3D.Objex, MalluTechneer (no Qisa Cafe); add/archive/restore/delete "Test Co".
   - Open Team, Billing, Accounting, Salary, Tasks, Projects, Components without errors.

### B. Go Live with Phase 0
4. **Take a LIVE Backup Export first** (`https://jk-enterprises-client-v8pa.vercel.app/` → Admin login → Settings → Backup → Export). Mandatory before merging.
5. **Merge PR on GitHub:** `Pull requests → New pull request → base: main, compare: erp-upgrade → Create → Merge`.
   *(Optional: push local `erp-upgrade` commits first if you want the seed-hygiene fix included in the PR.)*
6. **Post-merge checks:**
   - Log in again on live URL (one-time logout is expected).
   - Run `live-check.mjs` against `https://jk-enterprises-client-v8pa.vercel.app`.
   - Remove **Qisa Cafe** in live Companies screen (archive or delete).
7. **Security cleanup:**
   - Replace Production `SESSION_SECRET` with a fresh random string (the earlier terminal output appeared in a screenshot).
   - Make GitHub repo **Private** + protect `main` with PR ruleset.
   - Rotate leaked Supabase/Cloudflare R2 keys in Production and revoke old GitHub token.

### C. Start Phase A (After Owner Approval)
8. Review and approve **[EDUKKIT_PHASE_A_DESIGN.md](EDUKKIT_PHASE_A_DESIGN.md)**.
9. Confirm the **top 3–4 priority modules for January** (CRM/Leads, Quotations/Billing, Products/Purchase/Stock/BOM, Workshops/Courses, Cash Flow/P&L).
10. Begin Phase A Step A1 (Postgres SQL migrations on `erms-staging`, repositories, Dynamic RBAC).
