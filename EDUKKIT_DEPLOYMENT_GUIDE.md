# Deployment & test guide – Phase 0 (security foundation)

Applies to branch `erp-upgrade`. Do these in order. Nothing here touches `main` until step 8.

## 0. Read first – two things that can lock you out
1. **Take an Export before deploying.** Log in to the live site as admin and download the backup
   (Settings → Backup, or the Export button in the admin area). Keep the file somewhere safe.
2. **Rolling back the code does NOT bring old passwords back.** After this version runs once, all stored
   passwords are hashes. The old code compares plain text, so on old code nobody could log in. If you ever
   have to roll back: promote the previous deployment in Vercel **and** restore the backup from step 0.1
   (Settings → Restore). So the backup is mandatory, not optional.

## 1. Staging database + environment variables

Goal: the preview site (`erp-upgrade`) uses its OWN empty Supabase project, so testing can never touch the live data.

### 1A. Create the staging Supabase project (about 10 minutes)
1. supabase.com → **New project** → name `erms-staging`, same region as your live project, set a database password
   (save it; the app does not need it).
2. **SQL Editor** → run this (matches the verified live `erms_db` columns: `id integer`, `data jsonb`):
```sql
create table if not exists public.erms_db (
  id integer primary key,
  data jsonb not null
);
alter table public.erms_db enable row level security;
grant all on table public.erms_db to service_role;
```
*(The `grant all ... to service_role` line prevents Postgres `42501` permission errors when "Grant API access to new tables automatically" is left unchecked; public/`anon` access remains blocked by RLS.)*
3. **Project Settings → API** (or "API Keys"): copy the **Project URL** and the **secret key** (starts with `sb_secret_`,
   or the legacy `service_role` key). Never use the `anon`/publishable key.

### 1B. Vercel variables (Project → Settings → Environment Variables)
The same name can exist twice with different values: when you add a variable, tick only the environments it is for.
For the Preview ones you may choose "a specific branch" → `erp-upgrade`.

| Name | **Preview** only (staging) | **Production** only (live) |
|---|---|---|
| `SUPABASE_URL` | staging Project URL | live URL (as today) |
| `SUPABASE_SERVICE_ROLE_KEY` | staging secret key | the **new, rotated** live key |
| `SESSION_SECRET` | a random 32+ character string | a **different** random string |
| `ADMIN_INITIAL_PASSWORD` | a password you choose (first admin of the empty staging DB) | not needed |
| `CLOUDFLARE_R2_*` | **leave unset** – uploads then stay inside the data, fine for testing with small files | as today, rotated |

Generate a random secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Never put a live key into a Preview variable. Without `SESSION_SECRET` and without a Supabase key, login answers
"Server authentication is not configured." Variable changes only apply to NEW deployments: Deployments → ⋯ → Redeploy.

### 1C. First start of staging
The first request seeds the empty staging table. Log in as `owner@jkcompy.local` with the `ADMIN_INITIAL_PASSWORD`
you set (if you did not set it, a random one is printed once in Vercel → Deployments → Logs as `[seed] Created initial admin`).
If the table is missing or the keys are wrong the site answers "The database is temporarily unavailable" – that is the
safety net working; fix the SQL/keys and redeploy.
Optional: load real-shaped data into staging – Export from live, then in staging Settings → Restore. Staging then holds
real business data: keep the preview protected and do not share its link.

Optional hardening on the LIVE table (the app uses the service key, which ignores this setting):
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

## 9. Optional: Enable Project Vault Automatic Google Drive Save
When these 4 variables are added in **Vercel → Settings → Environment Variables** (Production), every project
and uploaded file in **Project Vault** is automatically saved into a subfolder inside your Google Drive folder
(alongside Cloudflare R2):

| Variable | Value |
|---|---|
| `GOOGLE_DRIVE_FOLDER_ID` | ID from your Google Drive folder URL (`https://drive.google.com/drive/folders/<THIS_ID>`) |
| `GOOGLE_DRIVE_CLIENT_ID` | Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID (Web application) |
| `GOOGLE_DRIVE_CLIENT_SECRET` | Matching OAuth 2.0 Client Secret |
| `GOOGLE_DRIVE_REFRESH_TOKEN` | Refresh token with `https://www.googleapis.com/auth/drive.file` scope (from OAuth Playground) |

If these variables are not set, Project Vault continues saving normally to Cloudflare R2 / database.
