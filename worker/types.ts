export type Role = "pm" | "member";
export type TaskStatus = "todo" | "doing" | "done";

export interface Member {
  id: number;
  name: string;
  email: string;
  username?: string | null;
  role: Role;
  workspace_id: number;
}

export interface Project {
  id: number;
  name: string;
  semester: string | null;
  deadline: string | null;
}

export interface TaskRow {
  id: number;
  project_id: number;
  assignee_id: number;
  title: string;
  status: TaskStatus;
  proof_url: string | null;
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
  open_tasks: TaskDTO[];
}

export interface ProjectProgress extends ProgressEntry {
  semester: string | null;
  deadline: string | null;
}

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  DEV_AUTH_BYPASS?: string;
}

export interface AppVariables {
  member: Member;
  authMode: "access" | "dev" | "password";
}
