export type Role = "pm" | "member";
export type TaskStatus = "todo" | "doing" | "done";
export type TaskReviewStatus = "pending" | "rejected" | "approved";

export interface Member {
  id: number;
  name: string;
  email: string;
  username?: string | null;
  role: Role;
  workspace_id?: number;
  is_system_admin: number;
  preferred_language?: "en" | "id" | null;
}

export interface MeResponse {
  member: Member;
  authMode: "access" | "dev" | "password";
  workspace_name?: string;
  system_admin_home_workspace_id?: number;
  devMembers?: Member[];
}

export interface ProjectSummary {
  id: number;
  name: string;
  workspace_id?: number;
  workspace_name?: string;
  semester: string | null;
  deadline: string | null;
  courses?: string[];
  total: number;
  done: number;
  doing: number;
  todo: number;
  overdue: number;
  stale: number;
  percentage: number | null;
  label: string;
  file_count: number;
}

export interface ClassSchedule {
  id: number;
  workspace_id?: number;
  workspace_name?: string;
  matkul: string;
  weekday: number;
  start_time: string;
  start_date: string;
  end_date: string | null;
  occurrence_limit: number | null;
  updated_at: string;
}

export interface TaskItem {
  id: number;
  workspace_id?: number;
  workspace_name?: string;
  project_id: number;
  assignee_id: number;
  assignee_ids: number[];
  assignee_names: string[];
  title: string;
  matkul: string | null;
  description?: string | null;
  status: TaskStatus;
  proof_url: string | null;
  review_status: TaskReviewStatus | null;
  review_requested_at: string | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  review_comment: string | null;
  due_date: string | null;
  updated_at: string;
  project_name: string;
  project_semester: string | null;
  assignee_name: string;
  assignee_email: string;
  is_overdue: boolean;
  days_overdue: number;
  is_stale: boolean;
  days_since_update: number;
}

export interface MemberProgress {
  id: number;
  workspace_id?: number;
  workspace_name?: string;
  name: string;
  email: string;
  username?: string | null;
  role: Role;
  is_system_admin?: number;
  total: number;
  done: number;
  doing: number;
  todo: number;
  overdue: number;
  stale: number;
  percentage: number | null;
  label: string;
  open_tasks: TaskItem[];
}

export interface HelpRequestMessage {
  id: number;
  request_id: number;
  sender_id: number;
  sender_name: string;
  body: string;
  created_at: string;
}

export interface HelpRequest {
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
  messages: HelpRequestMessage[];
}

export interface ProjectProgress {
  id: number;
  name: string;
  workspace_id?: number;
  workspace_name?: string;
  semester: string | null;
  deadline: string | null;
  total: number;
  done: number;
  doing: number;
  todo: number;
  overdue: number;
  stale: number;
  percentage: number | null;
  label: string;
}

export interface ProgressResponse {
  summary: {
    total_tasks: number;
    done_tasks: number;
    open_tasks: number;
    overdue_tasks: number;
    stale_tasks: number;
    late_members: number;
    total_projects: number;
    total_members: number;
    percentage: number | null;
    label: string;
  };
  members: MemberProgress[];
  projects: ProjectProgress[];
}

export interface AdminDashboardData {
  workspace_id: number | "all";
  workspaces: Array<{ id: number; name: string }>;
  progress: ProgressResponse;
  members: Member[];
  projects: ProjectSummary[];
  tasks: TaskItem[];
  class_schedules: ClassSchedule[];
}

export interface VaultFile {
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
  project_name: string | null;
  project_semester: string | null;
  uploaded_by_name: string | null;
}

export interface NotificationItem {
  id: number;
  workspace_id: number;
  recipient_id: number;
  actor_id: number | null;
  actor_name: string | null;
  kind:
    | "help_request"
    | "help_reply"
    | "task_review"
    | "task_approved"
    | "task_rejected"
    | "task_assigned";
  title: string;
  body: string;
  help_request_id: number | null;
  help_request_status: "open" | "resolved" | null;
  task_id: number | null;
  task_status: TaskStatus | null;
  task_review_status: "pending" | "approved" | "rejected" | null;
  is_read: number;
  created_at: string;
}
