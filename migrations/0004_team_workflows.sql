ALTER TABLE members ADD COLUMN username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_username
  ON members(username COLLATE NOCASE) WHERE username IS NOT NULL;

ALTER TABLE member_invites ADD COLUMN username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_member_invites_username
  ON member_invites(username COLLATE NOCASE) WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS task_assignees (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, member_id)
);

INSERT OR IGNORE INTO task_assignees (task_id, member_id)
SELECT id, assignee_id FROM tasks;

CREATE TRIGGER IF NOT EXISTS trg_tasks_assign_primary_member
AFTER INSERT ON tasks
BEGIN
  INSERT OR IGNORE INTO task_assignees (task_id, member_id)
  VALUES (NEW.id, NEW.assignee_id);
END;

CREATE INDEX IF NOT EXISTS idx_task_assignees_member_id
  ON task_assignees(member_id);

CREATE TABLE IF NOT EXISTS help_requests (
  id INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_help_requests_participants
  ON help_requests(workspace_id, requester_id, recipient_id, updated_at);

CREATE TABLE IF NOT EXISTS help_request_messages (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES help_requests(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_help_request_messages_request_id
  ON help_request_messages(request_id, id);

UPDATE workspaces SET name = 'SKS Project'
WHERE id = 1 AND name = 'TeamPulse Workspace';
