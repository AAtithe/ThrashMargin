# DEPLOY.md — Thrash Margin deployment guide

## Stack

| Layer    | Service    | Cost              |
|----------|------------|-------------------|
| Frontend | Vercel     | Free tier         |
| API      | Vercel     | Free tier (serverless functions) |
| Database | Supabase   | Free tier (500MB) |
| Domain   | Cloudflare | ~£10/yr (optional)|

---

## 1. Supabase — run the schema

1. Go to your Supabase project → **SQL Editor**
2. Paste the contents of `db/schema.sql` (repo root) and run it
3. Go to **Settings → Database → Connection string → Transaction mode**
4. Copy the URL — it looks like:
   ```
   postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres
   ```
   This is your `DATABASE_URL`.
5. Admins: nothing to run. The role column and the `login_failures` and `admin_audit` tables
   are added automatically on first use. On a database with no admin yet, the oldest account
   becomes the first admin when it signs in; after that admins are granted and removed on the
   portal's Admin page. (`ADMIN_USERNAMES` is no longer read; delete it from Vercel.)
   Optionally, set `DATABASE_CA_CERT` to Supabase's CA certificate (Project Settings → Database →
   SSL configuration) so the API verifies it is talking to the real database.
6. Backups: in Supabase, **Database → Backups**, confirm daily backups are listed. The table
   definitions are in `db/schema.sql`, but the data exists only in Supabase and its backups.
7. Uptime: point a free uptime monitor (for example UptimeRobot or Better Stack) at
   `https://<your domain>/api/health`, checking every 5 minutes. It answers 200 only when the
   database is reachable and 503 otherwise, so the monitor emails you when the site is down.

---

## 2. Vercel — deploy frontend + API

**This project no longer deploys standalone.** As of the Banco di Niccolo portal (see repo-root `vercel.json`), the single Vercel project covers the whole monorepo: a landing page at `/`, this app under `/thrash-margin/`, Niccolo under `/niccolo/`, and this app's `api/` functions re-exported via thin shims at repo-root `/api/*`. Root Directory is **empty / repo root**, not `thrash-margin` — leave it that way. The build is driven by `scripts/build-portal.sh`, not by anything in this folder.

1. Go to [vercel.com](https://vercel.com) → **New Project** → Import `AAtithe/ThrashMargin`
2. Leave **Root Directory** empty (repo root)
3. Framework preset: **Other** (Vercel auto-detects from the repo-root `vercel.json`)
4. Add these **Environment Variables** in the Vercel dashboard (same as before — the API's env vars are unaffected by the portal restructuring):

   | Key              | Value                                      |
   |------------------|--------------------------------------------|
   | `DATABASE_URL`   | Your Supabase Transaction mode URL (above) |
   | `JWT_SECRET`     | Run `openssl rand -base64 32` to generate  |
   | `CORS_ORIGIN`    | Leave unset. The pages and API share one origin, so no other site is allowed to call the API. Set it only to let a local dev server on another port call a deployed API. |

   Optional, for the Admin page's **Email friends** tab (`api/_lib/outreach.ts`). Without them the tab still keeps the friends list and drafts emails, and says sending is not set up:

   | Key                 | Value |
   |---------------------|-------|
   | `RESEND_API_KEY`    | From [resend.com](https://resend.com), after verifying the sending domain there (Domains → Add, then the DNS records it gives you). |
   | `OUTREACH_FROM`     | The sender, on that verified domain: `Tom Stanley <tom@yourdomain.co.uk>`. |
   | `OUTREACH_REPLY_TO` | Optional: where replies go, if not the sender address. |
   | `PORTAL_URL`        | The public address links and pictures in emails point at, e.g. `https://games.yourdomain.co.uk`. Set it if you use the monthly letter: the daily run has no Admin page to take the address from, and the game pictures (`landing/img/email/*.jpg`) only load from a public address. The build also uses it to give the Race of Scorpions page absolute link-preview addresses, so a shared link shows a picture. |
   | `CRON_SECRET`       | Turns on the monthly letter's daily run (`api/outreach-monthly.ts`, scheduled in `vercel.json` at 09:00 UTC). Any long random string: `openssl rand -base64 32`. Vercel sends it with each scheduled call; without it the endpoint refuses every call and the letter goes only when an admin presses Send this month's now. The same daily run sends online matches' turn reminders (`api/_lib/turnNudges.ts`), which need this and the two email settings above; without them no reminder is sent. |
   | `OUTREACH_MASTHEAD` | Optional: the name across the top of every email. Defaults to `Tom's Games`. |
   | `RELAY_SECRET`      | Optional: turns on Fireline's online battles. The secret the portal signs seat tickets with, the same value as the relay's own (`packages/relay/README.md`). At least 32 characters, never the same as `JWT_SECRET`: `openssl rand -base64 32`. Without it (or `RELAY_URL`), asking for a ticket answers that online battles are not open yet. |
   | `RELAY_URL`         | Optional, with `RELAY_SECRET`: where the relay is, `wss://<the relay's host>`. The CSP's `connect-src` must allow it too. |
   | `ANTHROPIC_API_KEY` | Already set if the Founder's Ledger coach is on; also turns on "Write with Claude" for these emails and the monthly letter's opening note. |

5. Deploy — Vercel runs `scripts/build-portal.sh` (builds Niccolo and this client under their own subpaths, assembles the landing page) and deploys the root-level `api/` functions automatically.

---

## 3. Local development

```bash
# Install dependencies
npm install && cd client && npm install && cd ..

# Copy and fill in env vars
cp .env.example .env.local

# Run everything (Vercel CLI serves frontend + API functions on one port)
npm run dev   # runs `vercel dev` on http://localhost:3000
```

Install Vercel CLI if you don't have it: `npm i -g vercel`  
On first run, `vercel dev` will ask you to link to your Vercel project.

---

## 4. Custom domain (optional)

1. Buy a domain via Cloudflare Registrar
2. In Vercel: Settings → Domains → Add your domain
3. Add the CNAME record Vercel gives you in Cloudflare DNS
4. Update `CORS_ORIGIN` in Vercel env vars to your custom domain

---

## Environment variable summary

```
DATABASE_URL=postgresql://postgres.[ref]:[pw]@aws-0-[region].pooler.supabase.com:6543/postgres
JWT_SECRET=<32+ char random string>
CORS_ORIGIN=https://your-domain.vercel.app
# Optional: Admin page, Email friends
RESEND_API_KEY=re_...
OUTREACH_FROM=Tom Stanley <tom@yourdomain.co.uk>
OUTREACH_REPLY_TO=
PORTAL_URL=https://games.yourdomain.co.uk
CRON_SECRET=<32+ char random string>
OUTREACH_MASTHEAD=
# Optional: Fireline's online battles, once the relay runs (packages/relay/README.md)
RELAY_SECRET=<32+ char random string, the relay's too>
RELAY_URL=wss://relay.yourdomain.co.uk
```
