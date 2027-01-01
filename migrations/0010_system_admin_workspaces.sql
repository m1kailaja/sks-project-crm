ALTER TABLE members
  ADD COLUMN is_system_admin INTEGER NOT NULL DEFAULT 0
  CHECK (is_system_admin IN (0, 1));

CREATE TABLE IF NOT EXISTS system_admin_setup (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  member_id INTEGER NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
