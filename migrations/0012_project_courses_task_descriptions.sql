CREATE TABLE IF NOT EXISTS project_courses (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, name COLLATE NOCASE)
);

CREATE INDEX IF NOT EXISTS idx_project_courses_project_sort
  ON project_courses(project_id, sort_order, name);

ALTER TABLE tasks ADD COLUMN description TEXT;
