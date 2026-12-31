CREATE TABLE class_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  matkul TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL CHECK (
    start_time GLOB '[0-2][0-9]:[0-5][0-9]'
    AND substr(start_time, 1, 2) BETWEEN '00' AND '23'
  ),
  start_date TEXT NOT NULL,
  end_date TEXT,
  occurrence_limit INTEGER,
  created_by INTEGER REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK (
    (end_date IS NOT NULL AND occurrence_limit IS NULL)
    OR (
      end_date IS NULL
      AND occurrence_limit IS NOT NULL
      AND occurrence_limit BETWEEN 1 AND 520
    )
  )
);

CREATE INDEX idx_class_schedules_workspace ON class_schedules(workspace_id, weekday, start_time);

CREATE TABLE class_notification_deliveries (
  schedule_id INTEGER NOT NULL REFERENCES class_schedules(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  occurrence_date TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (schedule_id, member_id, occurrence_date)
);
