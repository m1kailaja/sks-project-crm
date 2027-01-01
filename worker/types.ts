export type Role = "pm" | "member";
export type TaskStatus = "todo" | "doing" | "done";
export type TaskReviewStatus = "pending" | "rejected" | "approved";

export interface Member {
  id: number;
  name: string;
  email: string;
  username?: string | null;
  role: Role;
  workspace_id: number;
  is_system_admin: number;
  preferred_language?: "en" | "id" | null;
}

export interface Project {
  id: number;
  name: string;
  semester: string | null;
  deadline: string | null;
  courses?: string[];
}

export interface ClassScheduleRow {
  id: number;
  workspace_id: number;
  workspace_name?: string;
  matkul: string;
  weekday: number;
  start_time: string;
  start_date: string;
  end_date: string | null;
  occurrence_limit: number | null;
  updated_at: string;
}

export interface TaskRow {
  id: number;
  workspace_id?: number;
  workspace_name?: string;
  project_id: number;
  assignee_id: number;
  title: string;
  matkul: string | null;
  description?: string | null;
  status: TaskStatus;
  proof_url: string | null;
  review_status: TaskReviewStatus | null;
  review_requested_at: string | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  review_comment?: string | null;
  due_date: string | null;
  updated_at: string;
  project_name?: string;
  project_semester?: string | null;
  assignee_name?: string;
  assignee_email?: string;
  assignee_ids?: number[];
  assignee_names?: string[];
}

export interface TaskDTO extends TaskRow {
  is_overdue: boolean;
  days_overdue: number;
  is_stale: boolean;
  days_since_update: number;
}

export interface HelpRequestRow {
  id: number;
  workspace_id: number;
  requester_id: number;
  recipient_id: number;
  task_id: number | null;
  status: "open" | "resolved";
  created_at: string;
  updated_at: string;
  requester_name: string;
  recipient_name: string;
  task_title: string | null;
}

export interface HelpRequestMessageRow {
  id: number;
  request_id: number;
  sender_id: number;
  body: string;
  created_at: string;
  sender_name: string;
}

export interface FileRow {
  id: number;
  project_id: number | null;
  workspace_id?: number;
  workspace_name?: string;
  uploaded_by: number | null;
  title: string;
  matkul: string | null;
  type: string | null;
  drive_url: string | null;
  repo_url: string | null;
  project_name?: string | null;
  project_semester?: string | null;
  uploaded_by_name?: string | null;
}

export interface ProgressEntry {
  id: number;
  name: string;
  total: number;
  done: number;
  doing: number;
  todo: number;
  overdue: number;
  stale: number;
  percentage: number | null;
  label: string;
}

export interface MemberProgress extends ProgressEntry {
  email: string;
  role: Role;
  workspace_id?: number;
  workspace_name?: string;
  open_tasks: TaskDTO[];
}

export interface ProjectProgress extends ProgressEntry {
  workspace_id?: number;
  workspace_name?: string;
  semester: string | null;
  deadline: string | null;
}

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  DEV_AUTH_BYPASS?: string;
  BOOTSTRAP_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export interface AppVariables {
  member: Member;
  authMode: "access" | "dev" | "password";
  systemAdminHomeWorkspaceId: number;
}
