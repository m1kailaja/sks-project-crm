UPDATE tasks
SET due_date = due_date || 'T23:59'
WHERE length(due_date) = 10
  AND due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';
