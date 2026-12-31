# Design

## Stack
React (Vite), Tailwind, shadcn/ui, Hono on Cloudflare Workers, D1, Cloudflare Access, Google Drive for files.

## Data
```sql
CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK (role IN ('pm','member')));
CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL, semester TEXT, deadline TEXT);
CREATE TABLE tasks (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id), assignee_id INTEGER NOT NULL REFERENCES members(id), title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')), proof_url TEXT, due_date TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE files (id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id), uploaded_by INTEGER REFERENCES members(id), title TEXT NOT NULL, type TEXT, drive_url TEXT, repo_url TEXT);
```

## API
| Route | Who |
|---|---|
| GET /api/me, /api/projects, /api/tasks, /api/progress, /api/files | Team |
| POST /api/projects, /api/tasks | PM |
| PATCH /api/tasks/:id (status, proof) | Owner or PM; only PM reopens Done |
| POST /api/files | Team |
| DELETE /api/projects/:id, /api/tasks/:id, /api/files/:id | PM |

The Worker validates the Access token, matches the email to a member and checks the role on the server.

## Screens
Overview, My Tasks, Team (progress cards), Vault. Overdue uses a text label, not color alone. Small celebration at 100%.

## Security & Architecture Notes
- Cloudflare Access JWT (`Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie) is verified with `jose` against `${ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs` checking `iss` and `aud` (`ACCESS_AUD`).
- When `DEV_AUTH_BYPASS === "true"` AND no Access JWT is present AND the request targets localhost/test mode, the Worker reads `X-Dev-Email` strictly for local development/testing (never enabled in production `wrangler.toml` vars).
- All role and ownership checks are enforced in the Hono Worker before mutating D1.
- Cascading deletes for projects handle child `tasks` and nullify or remove `files` appropriately inside D1 batch statements so foreign key constraints are respected (specifically, delete tasks in project and set `files.project_id = NULL` or delete project files cleanly—we will delete project tasks and keep/unlink or allow PM choice; keeping vault files by setting `project_id = NULL` preserves past work!).
- Optional safe URL validation (`http://` or `https://` only) for `proof_url`, `drive_url`, and `repo_url`.
- Bonus nice-to-have fields? Keep the D1 schema exact to the spec first (`members`, `projects`, `tasks`, `files`), and derive the 3-day stale warning from `updated_at` and status != `'done'` without changing the schema!
