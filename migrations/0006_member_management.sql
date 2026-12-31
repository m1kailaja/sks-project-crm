ALTER TABLE members
  ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1
  CHECK (is_active IN (0, 1));

CREATE INDEX IF NOT EXISTS idx_members_workspace_active
  ON members(workspace_id, is_active, role);
