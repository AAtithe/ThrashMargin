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

   Optional, for the Admin page's **Email friends and family** tab (`api/_lib/outreach.ts`). Without them the tab still keeps the friends list and drafts emails, and says sending is not set up:

   | Key                 | Value |
   |---------------------|-------|
   | `RESEND_API_KEY`    | From [resend.com](https://resend.com), after verifying the sending domain there (Domains → Add, then the DNS records it gives you). |
   | `OUTREACH_FROM`     | The sender, on that verified domain: `Tom Stanley <tom@yourdomain.co.uk>`. |
   | `OUTREACH_REPLY_TO` | Optional: where replies go, if not the sender address. |
   | `PORTAL_URL`        | The public address links and pictures in emails point at, e.g. `https://games.yourdomain.co.uk`. Set it if you use the monthly letter or the real-time games' table calls (which send nothing without it): the daily run has no Admin page to take the address from, and the game pictures (`landing/img/email/*.jpg`) only load from a public address. The build also uses it to give the Three Stag Race page absolute link-preview addresses, so a shared link shows a picture. |
   | `CRON_SECRET`       | Turns on the monthly letter's daily run (`api/outreach-monthly.ts`, scheduled in `vercel.json` at 09:00 UTC). Any long random string: `openssl rand -base64 32`. Vercel sends it with each scheduled call; without it the endpoint refuses every call and the letter goes only when an admin presses Send this month's now. The same daily run sends online matches' turn reminders (`api/_lib/turnNudges.ts`), which need this and the two email settings above; without them no reminder is sent. |
   | `OUTREACH_MASTHEAD` | Optional: the name across the top of every email. Defaults to `Tom's Games`. |
   | `RELAY_SECRET`      | Optional: turns on Fireline's online battles. The secret the portal signs seat tickets with, the same value as the relay's own (`packages/relay/README.md`). At least 32 characters, never the same as `JWT_SECRET`: `openssl rand -base64 32`. Without it (or `RELAY_URL`), asking for a ticket answers that online battles are not open yet. |
   | `RELAY_URL`         | Optional, with `RELAY_SECRET`: where the relay is, `wss://three-stag-relay.onrender.com` (section 5). The CSP's `connect-src` in `vercel.json` must allow it: the build checks, and fails with what to change if it does not (`scripts/check-relay-csp.mjs`). |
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

## 5. The relay on Render (the real-time online games)

Fireline's online battles, The House of Niccolò's online fortunes and Rivals in Rise of The Bird and The
Bastard are carried by the relay (`packages/relay`), a small service that holds WebSockets open, which a
Vercel function cannot. Until it runs, all three say that online play is not open yet; every other game's
online play needs nothing more. The turn-based games run on the portal alone.

1. **Make the secret.** `openssl rand -base64 32`. Keep it to paste twice. Never the same as `JWT_SECRET`.
2. **Render: New, Blueprint**, and pick this repository. Render reads `render.yaml` (one web service,
   `three-stag-relay`, Starter plan, Frankfurt, one instance) and asks for two values:
   - `RELAY_SECRET`: the secret from step 1.
   - `RELAY_ORIGINS`: the portal's address, e.g. `https://games.yourdomain.co.uk` (add the
     `vercel.app` address too, comma-separated, if people use it).
   Apply. When the deploy is live, `https://three-stag-relay.onrender.com/health` answers `ok 0`.
   The Starter plan is deliberate: the free plan sleeps when idle and drops every connection, which ends
   any game in play.
3. **Vercel: Settings, Environment Variables** (Production): `RELAY_SECRET` (the same secret) and
   `RELAY_URL` = `wss://three-stag-relay.onrender.com`. Redeploy production.
4. **Check it.** In Fireline's lobby, Online battles, open a battle, join it from a second account and
   start: both should reach the battle. The House's lobby, Online fortunes, the same. In
   Rise of The Bird and The Bastard's lobby, Playing with friends: open a table, sit down at it from a second
   account with the code, and begin.

If Render gives the service another address (the name was taken), or you put it on a custom domain, put
that address in `render.yaml`'s comment and in `vercel.json`'s `connect-src`, and set `RELAY_URL` to it:
the build refuses a `RELAY_URL` the policy does not allow, so a mistake here stops the deploy rather than
breaking the games. A relay redeploy ends every room (they live in memory). The House's games and Rivals
start again from their last save point; a Fireline battle does not. A change under `packages/relay` redeploys
it by itself, so merge one when nobody is playing.

---

## 6. When a game is released (Rise of The Bird and The Bastard, December 2026)

Deploying the release is not quite the whole of it. The game is on at once for every account whose games were
never changed by an admin. It is **not** turned on for these, because no release overrules what an admin chose:

- an account you have ever turned any game on or off for, one at a time or with an "everyone" button. The portal
  wrote that account's list of games out at that moment, and a list names only the games it names. Your own
  account is one if you turned The Founder's Ledger or the wedding planner on for it, and so is anybody you share
  the planner with. If you had already turned this game on for it while it was being built, it still has it;
- every account, if you ever pressed "On for everyone" on The Founder's Ledger or the wedding planner, or "Off for
  everyone" on any other game;
- new accounts, if you ever changed a "New accounts" switch.

What to press. Sign in, **Admin** in the bar, the **Users and game access** tab, and under **Game access** find the
card **Rise of The Bird and The Bastard**.

1. Read "N of M accounts have access" on the card. If N is M, every account has it: go to step 3.
2. Press **On for everyone** and confirm. It changes this game only, and only for the accounts without it. If there
   is an account you keep to a few games on purpose, use the switches instead: in **Users**, below, the column
   **Bird & Bastard**, one switch a person.
3. Look at the **New accounts** switch on the same card. If it is off, press it. (If you have never changed a New
   accounts switch on any card it is on already, and it is best left alone: changing one fixes the list, and a game
   released later is then off for new accounts until you switch it on.)

Do this before anybody is emailed about the game. The **Monthly letter** (Admin, **Email friends and family**), if it is on,
will send the new introduction, "5. The Bird and The Bastard", on its next day to every friend who has had the four
before it, except anybody emailed in the 20 days before, who gets it the month after. A friend with no account can make one from the link; if step 3 was missed they would then be told the
game is not turned on for them.

A player who was signed in through the release sees the game the next time the welcome page, their profile or the
game's own page is opened.

---

## Environment variable summary

```
DATABASE_URL=postgresql://postgres.[ref]:[pw]@aws-0-[region].pooler.supabase.com:6543/postgres
JWT_SECRET=<32+ char random string>
CORS_ORIGIN=https://your-domain.vercel.app
# Optional: Admin page, Email friends and family
RESEND_API_KEY=re_...
OUTREACH_FROM=Tom Stanley <tom@yourdomain.co.uk>
OUTREACH_REPLY_TO=
PORTAL_URL=https://games.yourdomain.co.uk
CRON_SECRET=<32+ char random string>
OUTREACH_MASTHEAD=
# Optional: the real-time online games (Fireline, The House of Niccolò, Rivals), once the relay runs (section 5)
RELAY_SECRET=<32+ char random string, the relay's too>
RELAY_URL=wss://three-stag-relay.onrender.com
```
