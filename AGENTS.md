# SKS Project — agent notes

React 19 + Vite frontend, Hono Worker API, Cloudflare D1, Tailwind CSS 4.
Node 22+ and npm required.

## Layout
- `src/` — frontend (entry `src/main.tsx`, alias `@/*` → `./src/*`)
- `worker/` — Hono API (entry `worker/index.ts`, wrangler `main`)
- `migrations/` — D1 schema migrations (0001–0013.sql)
- `db/seed.sql` — local sample data
- `tests/` — Vitest API/permission tests; runs against in-memory sqlite via `tests/d1-mock.ts`
- `dist/` — vite build output (gitignored); `wrangler.toml` serves it as Worker assets

## Developer commands
- `npm install` — install dependencies
- `npm run dev` — Vite on :5173; proxies `/api` to `http://127.0.0.1:8787`
- `npm run dev:worker` — local Worker on :8787 (`wrangler dev`)
- `npm run build` — `vite build` → `dist/`
- `npm run typecheck` — `tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.worker.json --noEmit` (two projects)
- `npm test` — `vitest run`; `npm run test:watch` for watch mode
- `npm run db:migrate:local` / `npm run db:seed:local` — apply migrations, then seed local D1
- `npm run deploy` — `npm run build && wrangler deploy`

## Local dev order (easy to get wrong)
1. `npm install`
2. `npm run db:migrate:local && npm run db:seed:local`
3. Terminal 1: `npm run dev:worker` (Worker :8787)
4. Terminal 2: `npm run dev` (Vite :5173)
5. Open http://localhost:5173

The frontend and Worker must run together — Vite proxies `/api` to the Worker. Running only `npm run dev` leaves API calls failing.

## Environment (`.dev.vars`, gitignored)
Copy `.dev.vars.example` → `.dev.vars` (never commit it).
- `BOOTSTRAP_KEY` (32+ random chars) is required once to create the first system owner via `/api/setup`; without it setup returns 503.
- `DEV_AUTH_BYPASS=true` enables password-less local dev identity with an `X-Dev-Email` header. Ignored on non-localhost requests. Never set in production.
- Optional Web Push test values: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Generate with `npm run push:generate-vapid-keys`.

## Tests
- `npm test` runs `vitest run`. Tests import worker modules with `.ts` extensions and run against an in-memory sqlite D1 mock that applies all `migrations/` + `db/seed.sql` (see `tests/d1-mock.ts`).
- Requires Node 22+ (`node:sqlite`, `node:crypto`). No separate vitest config file.

## Typecheck
- Two tsconfig projects, run both: app (`tsconfig.app.json`, includes `src/`) then worker (`tsconfig.worker.json`, includes `worker/`).
- `strict`, `noUnusedLocals`, `noUnusedParameters`, `isolatedModules`, `moduleDetection: "force"`, `allowImportingTsExtensions: true` — new worker files import with `.ts` extensions (matching existing `worker/*.ts`).

## Deployment
1. `npx wrangler login`
2. `npx wrangler d1 create team-dashboard-db` (put its ID in `wrangler.toml` `[[d1_databases]]`)
3. `npm run db:migrate:remote` before deploying whenever migrations changed
4. Set secrets (never commit): `npx wrangler secret put BOOTSTRAP_KEY` and the VAPID keys. Do not put `DEV_AUTH_BYPASS = "true"` in production `[vars]`.
5. `npm run deploy`
- Do **not** run `npm run db:seed:remote` on a real team workspace.
- `wrangler.toml` crons run `* * * * *` (class attendance reminders); deadline reminders run at 09:00 WIB daily. Changing the schedule means editing `[triggers] crons`.

## Nothing configured
- No linter or formatter is installed (`eslint`/`prettier` absent). Do not suggest `npm run lint` or format tooling that isn't here.

## Auth/security basics relevant to code changes
- Sessions: `teampulse_session` HttpOnly cookie; token stored hashed.
- 5 bad attempts → 3-minute lockout per username + IP. Passwords ≥ 12 chars, PBKDF2-SHA-256 (100k iterations).
- Cloudflare Access JWT (`Cf-Access-Jwt-Assertion` header / `CF_Authorization` cookie) validated against `ACCESS_TEAM_DOMAIN` + `ACCESS_AUD`.
- Workspace boundaries and role checks are enforced in the Worker (`worker/auth.ts`, `worker/validation.ts`), not just the UI.
