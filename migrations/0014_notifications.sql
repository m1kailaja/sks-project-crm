CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('help_request', 'help_reply', 'task_review', 'task_approved', 'task_rejected', 'task_assigned')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  help_request_id INTEGER REFERENCES help_requests(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON notifications(recipient_id, is_read, id DESC);
