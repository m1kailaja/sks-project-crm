# SKS Project

### A shared workspace for projects, assignments, and team progress

SKS Project helps a small team organize work in one place. PMs can create projects and assign a task to one or more teammates; members can update shared task status, request help privately, and track their own work.

**Built with** React 19 · TypeScript · Vite · Tailwind CSS 4 · Hono · Cloudflare Workers · Cloudflare D1

---

## What you can do

| Area | Includes |
|---|---|
| **Projects** | Track project deadlines, task totals, and completion; set a project-specific course list. |
| **Shared tasks** | Assign a task to multiple people while keeping one shared status, with a course dropdown, short description, and WIB deadline time (defaults to 23:59). |
| **Team dashboard** | See personal assignments, team workload, overdue tasks, and project progress. |
| **Private help** | Start a task-linked conversation with a teammate or PM; only participants can read it. |
| **Team accounts** | Sign in with usernames, invite teammates, issue password resets, and promote or demote members. |
| **Project Vault** | Save, search, and organize Drive and Git links; filter by project and course. |

### Roles

| Permission | PM | Member |
|---|:---:|:---:|
| Create projects and assign tasks | Yes | — |
| Update tasks assigned to them | Yes | Yes |
| Reopen completed tasks | Yes | — |
| View team progress | Yes | Yes |
| Promote or demote teammates | Yes | — |
| Create help requests | Yes | Yes |
| Read or reply to a help thread | Participants only | Participants only |
| Add and search Vault links | Yes | Yes |
| Delete Vault links | Yes | — |

The workspace always keeps at least one PM.

---

## Run locally

### Requirements

- Node.js 22+ and npm
- Wrangler (installed with the project dependencies)

### 1. Install packages

```bash
npm install
```

### 2. Prepare the local database

```bash
npm run db:migrate:local
npm run db:seed:local
```

The seed command adds sample data to the default local workspace.

### 3. Start the app

Open two terminals from the project directory.

**Terminal 1 — API**

```bash
npm run dev:worker
```

**Terminal 2 — web app**

```bash
npm run dev
```

Open <http://localhost:5173>.

### 4. Set up your team

Add `BOOTSTRAP_KEY` to your ignored `.dev.vars` file as a random secret of at least 32 characters. Keep it private. On first run, use that key once to create the system owner account or promote an existing username. Public workspace setup is then closed. The owner can create separate groups from **Workspaces**; Miki is automatically the PM and system admin in each group, so no additional PM credentials are needed. Switch the active group from the app-wide group selector, then invite members into that group's separate dashboard. Passwords must be at least 12 characters.

Invite links expire after 7 days. PM-issued password reset links expire after 1 hour and should also be shared privately. The app does not send email.

---

## Development commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Vite frontend. |
| `npm run dev:worker` | Start the local Cloudflare Worker API. |
| `npm run typecheck` | Type-check the frontend and Worker. |
| `npm test` | Run API, authentication, and permission tests. |
| `npm run test:watch` | Run tests in watch mode. |
| `npm run build` | Create the production frontend build. |
| `npm run db:migrate:local` | Apply D1 migrations locally. |
| `npm run db:seed:local` | Load sample data locally. |

### Optional local API test identity

For local API testing only, copy `.dev.vars.example` to `.dev.vars`. The development identity mode requires an explicit `X-Dev-Email` request header and is ignored on non-localhost requests. Do not enable the development bypass in production.

---

## Production deployment

This project uses Cloudflare Workers and D1. Before deployment:

1. Authenticate Wrangler:
   ```bash
   npx wrangler login
   ```
2. Create a D1 database and put its ID in `wrangler.toml`:
   ```bash
   npx wrangler d1 create team-dashboard-db
   ```
3. Apply the schema to the remote database:
   ```bash
   npm run db:migrate:remote
   ```
   Run this before deploying whenever the project includes new migrations.
   Wrangler records applied migrations and applies only pending migration files. Keep the existing `database_id`: deploying the Worker and assets to the same D1 database does not replace its rows. `npm run deploy` does not migrate, seed, or reset D1.
4. Configure production secrets and verify the sign-in routes are reachable. Set a random one-time `BOOTSTRAP_KEY` with `npx wrangler secret put BOOTSTRAP_KEY`. Do not enable `DEV_AUTH_BYPASS` in production.
5. Build and deploy:
   ```bash
   npm run deploy
   ```

### Push notifications

Push reminders require HTTPS in production, a browser with Web Push support, and VAPID credentials. Generate a key pair locally with `npm run push:generate-vapid-keys`, then configure the values without committing them:

```bash
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_SUBJECT
```

Use a real contact such as `mailto:you@example.com` for `VAPID_SUBJECT`. For local development, put all three values in the ignored `.dev.vars` file. Never commit the private key.

The Worker sends attendance reminders 30 minutes after scheduled weekly classes to subscribed active workspace members, including PMs. The cron runs every minute for class reminders; deadline checks run every 15 minutes, and review decisions go to subscribed assignees. Deadline reminders stay at 09.00 WIB the day before. Members can enable or disable push from Settings. Apply all pending migrations, including `0014_notifications.sql`, before deploying this version; it creates the in-app notifications table without deleting existing rows.

Do **not** run `npm run db:seed:remote` for a real team workspace.

> The first system owner is created once using `BOOTSTRAP_KEY`; after that, only the system owner can create or rename workspaces, manage member accounts across groups, and view or manage Vault links across all groups. Miki's single account acts as a virtual PM in every active group; the server validates group-switch requests and keeps regular users restricted to their own workspace. The system owner and PMs can generate up to four member invite links per batch in Team or Workspaces, and can create additional batches later. Archiving a group disables its accounts but preserves its project, task, and Vault data. The system owner can permanently delete all Vault entries from an archived group in one action; this does not delete projects, tasks, accounts, or the original files in Drive or Git. Archived groups with no Vault entries are hidden from the Vault group filter. Permanent member deletion requires reassigning primary tasks first; related help conversations are deleted and Vault files remain without uploader attribution. Public signup and self-service workspace creation are disabled. Configure Cloudflare Access separately if you want an additional email/domain gate in front of the app. Password recovery links are manually shared by a PM.

---

## Project structure

```text
src/
  components/   Shared UI and dialogs
  lib/          API client, types, and utilities
  pages/        Dashboard, tasks, projects, team, help, and Vault views
worker/         Hono API and authentication
migrations/     D1 schema migrations
db/             Local sample data
tests/          API and permission tests
```

## Security notes

- Passwords are stored as salted PBKDF2-SHA-256 hashes with 100,000 iterations, within Cloudflare Workers' Web Crypto limit.
- Five consecutive incorrect password attempts for the same username and client IP trigger a three-minute sign-in lockout.
- Session tokens are random, stored hashed, and sent in HttpOnly cookies.
- Invite and reset codes are one-time, expiring links; share them privately.
- API routes enforce workspace boundaries and role checks in the Worker.
- Worker responses include a restrictive Content Security Policy and browser security headers; keep production traffic on HTTPS.
- System-owner workspace creation is enforced in the Worker, not only hidden in the UI.
- Help-request access is limited to the requester and recipient.
- The development auth bypass must remain off in production.
- Keep `BOOTSTRAP_KEY` and VAPID private keys in Cloudflare Worker secrets, never in source control or public `[vars]`. A free Cloudflare deployment does not by itself guarantee security; review Cloudflare account access, deployed secrets, and D1 migrations before launch.
