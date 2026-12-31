ALTER TABLE tasks ADD COLUMN matkul TEXT;
ALTER TABLE tasks ADD COLUMN review_status TEXT
  CHECK (review_status IN ('pending', 'rejected', 'approved'));
ALTER TABLE tasks ADD COLUMN review_requested_at TEXT;
ALTER TABLE tasks ADD COLUMN reviewed_by INTEGER REFERENCES members(id);
ALTER TABLE tasks ADD COLUMN reviewed_at TEXT;

ALTER TABLE files ADD COLUMN task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_files_task_id ON files(task_id);
