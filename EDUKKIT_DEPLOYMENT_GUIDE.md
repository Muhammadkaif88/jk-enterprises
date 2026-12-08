# Deployment & test guide – Phase 0 (security foundation)

Applies to branch `erp-upgrade`. Do these in order. Nothing here touches `main` until step 8.

## 0. Read first – two things that can lock you out
1. **Take an Export before deploying.** Log in to the live site as admin and download the backup
   (Settings → Backup, or the Export button in the admin area). Keep the file somewhere safe.
2. **Rolling back the code does NOT bring old passwords back.** After this version runs once, all stored
   passwords are hashes. The old code compares plain text, so on old code nobody could log in. If you ever
   have to roll back: promote the previous deployment in Vercel **and** restore the backup from step 0.1
   (Settings → Restore). So the backup is mandatory, not optional.

## 1. Environment variables (Vercel → Project → Settings → Environment Variables)
Add/check each of these for **both Production and Preview** (a variable ticked only for Production does not
exist in preview deployments):

| Name | Value |
|---|---|
| `SUPABASE_URL` | as today |
| `SUPABASE_SERVICE_ROLE_KEY` | the **new** key (rotate the one that was pasted in chat first) |
| `SESSION_SECRET` | a new random string, 32+ characters (e.g. generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `CLOUDFLARE_R2_*` (4 values) | as today (rotate the leaked ones first) |
| `ADMIN_INITIAL_PASSWORD` | optional; only used if the database is ever empty |

Without `SESSION_SECRET` **and** without a Supabase key, login answers "Server authentication is not configured."
After changing variables, redeploy (Deployments → ⋯ → Redeploy).

Optional hardening for the database table (Supabase → SQL editor). The app uses the service key, which ignores
this setting, so it is safe to turn on:
```sql
alter table erms_db enable row level security;
```

## 2. Open the preview
The branch was pushed, so Vercel has already built it: Vercel → Deployments → the `erp-upgrade` entry → Visit.
If the page asks you to log in to Vercel, that is Vercel's Deployment Protection (use your Vercel login, or create a
"Protection Bypass for Automation" secret and pass it as `VERCEL_PROTECTION_BYPASS` below).

## 3. Automated check (read-only – creates and changes nothing)
Run on your PC (Node 18+), from the project folder. Your passwords stay on your PC:
```bash
# Windows PowerShell
$env:BASE_URL="https://<your-preview>.vercel.app"; $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="..."; node scripts/live-check.mjs
# macOS / Linux / Git Bash
BASE_URL=https://<your-preview>.vercel.app ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' node scripts/live-check.mjs
```
Add `TECH_EMAIL` / `TECH_PASSWORD` (an ordinary staff login) to also test that staff cannot use admin functions.
Expected last line: `ALL CHECKS PASSED`. Any `FAIL` line says what is wrong – send it to me.

## 4. Manual checklist in the browser (preview URL)
Log in as **admin**:
- [ ] Login works; wrong password shows an error
- [ ] Settings → Backup → Export downloads a file
- [ ] Companies: add a "Test Co", archive/restore it, delete it (type its name)
- [ ] Team: list loads; open an employee
- [ ] Billing / Accounting / Salary / Tasks / Projects / Components open without errors
- [ ] Add one test expense and one test task; refresh the page; they are still there

Log in as an **ordinary staff** member (and, if you have one, a **manager**):
- [ ] They only see the sections they should
- [ ] Staff: a task assigned to them can be moved to In Progress
- [ ] Manager: can open Team but cannot change a role/password (shows "Only an admin…")

Log in as the **Accountant** staff category:
- [ ] Accounting, Billing and Salary (manual payment) work

Everyone: after the switch they must log in once again – that is expected.

## 5. If something fails
Do not merge. Send me the exact text of the error (and which step). Nothing on `main`/production has changed.

## 6. Merge = go live
GitHub → Pull requests → New → base `main`, compare `erp-upgrade` → Create → Merge. Vercel deploys production.

## 7. Check production
Run step 3 against the production URL. Open the site, log in, click through the main sections.

## 8. Afterwards (owner actions)
Make the repository private; change any password that appeared in the old `db.json` history; revoke the GitHub
token used for this work; confirm the leaked Supabase/Cloudflare keys were rotated.
