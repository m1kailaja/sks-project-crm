-- Sample team seed data for local development and demo.
-- Idempotent so re-running does not fail or duplicate rows.

INSERT OR IGNORE INTO members (id, name, email, role, workspace_id) VALUES
  (1, 'Alex Rivera', 'alex.pm@team.edu', 'pm', 1),
  (2, 'Maya Chen', 'maya@team.edu', 'member', 1),
  (3, 'Noah Patel', 'noah@team.edu', 'member', 1),
  (4, 'Sofia Alvarez', 'sofia@team.edu', 'member', 1),
  (5, 'Liam Brooks', 'liam@team.edu', 'member', 1);

-- Projects (includes a completed past project, an active project, and an empty project)
INSERT OR IGNORE INTO projects (id, name, semester, deadline, workspace_id) VALUES
  (1, 'Capstone Web App', 'Fall 2026', '2027-01-20', 1),
  (2, 'User Research Sprint', 'Fall 2026', '2027-01-12', 1),
  (3, 'Design System Refresh', 'Spring 2027', '2027-03-01', 1),
  (4, 'Smart Transit Archive', 'Spring 2026', '2026-05-15', 1);

-- Tasks (covers todo, doing, done, overdue, stale > 3 days, and 100% completion for Sofia & Smart Transit)
INSERT OR IGNORE INTO tasks (id, project_id, assignee_id, title, status, proof_url, due_date, updated_at) VALUES
  (1, 1, 2, 'Build API auth middleware', 'doing', 'https://github.com/team/capstone/pull/14', '2026-12-26', '2026-12-25T10:00:00Z'),
  (2, 1, 2, 'Write D1 schema migrations', 'done', 'https://github.com/team/capstone/commit/9a8b7c', '2026-12-18', '2026-12-17T15:30:00Z'),
  (3, 1, 3, 'Design dashboard overview wireframe', 'todo', NULL, '2026-12-28', '2026-12-20T09:00:00Z'),
  (4, 1, 3, 'Prepare sprint demo deck', 'doing', NULL, '2027-01-08', '2026-12-30T14:20:00Z'),
  (5, 1, 4, 'Set up CI lint and typecheck', 'done', 'https://github.com/team/capstone/actions', '2026-12-15', '2026-12-14T18:00:00Z'),
  (6, 2, 4, 'Synthesize interview notes', 'done', 'https://drive.google.com/file/d/research-notes-demo/view', '2026-12-22', '2026-12-21T16:45:00Z'),
  (7, 2, 1, 'Finalize usability test script', 'done', 'https://drive.google.com/file/d/usability-script-demo/view', '2026-12-20', '2026-12-19T11:10:00Z'),
  (8, 2, 2, 'Recruit 5 student testers', 'todo', NULL, '2027-01-06', '2026-12-29T08:00:00Z'),
  (9, 4, 1, 'Submit final poster PDF', 'done', 'https://drive.google.com/file/d/transit-poster-demo/view', '2026-05-10', '2026-05-09T20:00:00Z'),
  (10, 4, 3, 'Tag v1.0 release repository', 'done', 'https://github.com/team/smart-transit/releases/tag/v1.0', '2026-05-14', '2026-05-13T17:15:00Z');
-- Note: Liam (id=5) and Design System Refresh (id=3) intentionally have 0 tasks to verify "No tasks yet".

-- Vault Files (Drive and Git links across current and past semesters)
INSERT OR IGNORE INTO files (id, project_id, uploaded_by, title, type, drive_url, repo_url, workspace_id) VALUES
  (1, 4, 1, 'Smart Transit Final Presentation Deck', 'Slides', 'https://drive.google.com/file/d/smart-transit-deck/view', 'https://github.com/team/smart-transit', 1),
  (2, 4, 3, 'Transit API Backend Source', 'Repo', NULL, 'https://github.com/team/smart-transit-api', 1),
  (3, 4, 2, 'Final Project Report (PDF)', 'Report', 'https://drive.google.com/file/d/smart-transit-report/view', NULL, 1),
  (4, 1, 4, 'Architecture Diagram & ER Spec', 'Design', 'https://drive.google.com/file/d/capstone-architecture/view', 'https://github.com/team/capstone/blob/main/docs/arch.md', 1),
  (5, 2, 1, 'User Interview Recordings Folder', 'Folder', 'https://drive.google.com/drive/folders/interview-recordings', NULL, 1),
  (6, 1, 2, 'Frontend Starter Repository', 'Repo', NULL, 'https://github.com/team/capstone-web', 1);
