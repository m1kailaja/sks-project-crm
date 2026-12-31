PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO workspaces (id, name) VALUES (1, 'TeamPulse Workspace');

ALTER TABLE members ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id);
ALTER TABLE members ADD COLUMN password_hash TEXT;

ALTER TABLE projects ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id);
ALTER TABLE files ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id);

UPDATE members SET workspace_id = 1 WHERE workspace_id IS NULL;
UPDATE projects SET workspace_id = 1 WHERE workspace_id IS NULL;
UPDATE files SET workspace_id = 1 WHERE workspace_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_members_workspace_id ON members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_projects_workspace_id ON projects(workspace_id);
CREATE INDEX IF NOT EXISTS idx_files_workspace_id ON files(workspace_id);

CREATE TRIGGER IF NOT EXISTS members_require_workspace
BEFORE INSERT ON members
WHEN NEW.workspace_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'workspace_id is required');
END;

CREATE TRIGGER IF NOT EXISTS projects_require_workspace
BEFORE INSERT ON projects
WHEN NEW.workspace_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'workspace_id is required');
END;

CREATE TRIGGER IF NOT EXISTS files_require_workspace
BEFORE INSERT ON files
WHEN NEW.workspace_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'workspace_id is required');
END;

CREATE TABLE IF NOT EXISTS workspace_setup (
  workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS member_invites (
  token_hash TEXT PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('pm', 'member')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sessions_member_id ON sessions(member_id);

CREATE TABLE IF NOT EXISTS password_resets (
  member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
