import type {
  AdminDashboardData,
  MeResponse,
  HelpRequest,
  ClassSchedule,
  Member,
  NotificationItem,
  ProgressResponse,
  ProjectSummary,
  TaskItem,
  TaskReviewStatus,
  TaskStatus,
  VaultFile,
} from "./types";

const DEV_EMAIL_STORAGE_KEY = "teampulse_dev_email";
const WORKSPACE_CONTEXT_STORAGE_KEY = "sks_admin_workspace_context";

export class ApiError extends Error {
  status: number;
  email?: string;

  constructor(message: string, status: number, email?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.email = email;
  }
}

export function getStoredDevEmail(): string | null {
  try {
    return window.localStorage.getItem(DEV_EMAIL_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredDevEmail(email: string | null): void {
  try {
    if (email) {
      window.localStorage.setItem(DEV_EMAIL_STORAGE_KEY, email);
    } else {
      window.localStorage.removeItem(DEV_EMAIL_STORAGE_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

export function getStoredWorkspaceContext(): number | null {
  try {
    const stored = window.localStorage.getItem(WORKSPACE_CONTEXT_STORAGE_KEY);
    if (!stored) return null;
    const workspaceId = Number(stored);
    return Number.isSafeInteger(workspaceId) && workspaceId > 0
      ? workspaceId
      : null;
  } catch {
    return null;
  }
}

export function setStoredWorkspaceContext(workspaceId: number | null): void {
  try {
    if (workspaceId) {
      window.localStorage.setItem(WORKSPACE_CONTEXT_STORAGE_KEY, String(workspaceId));
    } else {
      window.localStorage.removeItem(WORKSPACE_CONTEXT_STORAGE_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const devEmail = getStoredDevEmail();
  if (devEmail && !headers.has("X-Dev-Email")) {
    headers.set("X-Dev-Email", devEmail);
  }
  if (!path.startsWith("/api/admin/") && !headers.has("X-Workspace-ID")) {
    const workspaceId = getStoredWorkspaceContext();
    if (workspaceId) headers.set("X-Workspace-ID", String(workspaceId));
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`,
      res.status,
      typeof data.email === "string" ? data.email : undefined
    );
  }

  return data as T;
}

export const api = {
  getSetupStatus: () => apiFetch<{ needsSetup: boolean }>("/api/setup/status"),
  setupWorkspace: (payload: {
    bootstrap_key: string;
    workspace_name: string;
    name: string;
    username: string;
    password: string;
    initial_members?: Array<{ name: string; username: string }>;
  }) =>
    apiFetch<{
      created: boolean;
      workspace_id: number;
      invites: Array<{ name: string; username: string; invite_code: string; expires_at: string }>;
    }>("/api/setup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAdminWorkspaces: () =>
    apiFetch<{
      workspaces: Array<{
        id: number;
        name: string;
        created_at: string;
        archived_at: string | null;
        member_count: number;
        has_system_admin: number;
        vault_file_count: number;
      }>;
    }>("/api/admin/workspaces"),
  getAdminDashboard: (workspaceId: number | "all" = "all") =>
    apiFetch<AdminDashboardData>(
      `/api/admin/dashboard?workspace_id=${encodeURIComponent(String(workspaceId))}`
    ),
  getAdminWorkspaceMembers: (workspaceId: number) =>
    apiFetch<{ members: Member[] }>(`/api/admin/workspaces/${workspaceId}/members`),
  getAdminWorkspaceProjects: (workspaceId: number) =>
    apiFetch<{ projects: Array<Pick<ProjectSummary, "id" | "name" | "semester" | "courses">> }>(
      `/api/admin/workspaces/${workspaceId}/projects`
    ),
  createAdminWorkspace: (payload: { workspace_name: string }) =>
    apiFetch<{
      workspace: { id: number; name: string };
    }>("/api/admin/workspaces", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAdminWorkspace: (workspaceId: number, name: string) =>
    apiFetch<{ updated: boolean; id: number; name: string }>(
      `/api/admin/workspaces/${workspaceId}`,
      { method: "PATCH", body: JSON.stringify({ name }) }
    ),
  archiveAdminWorkspace: (workspaceId: number) =>
    apiFetch<{ archived: boolean; id: number }>(
      `/api/admin/workspaces/${workspaceId}`,
      { method: "DELETE" }
    ),
  deleteAdminArchivedWorkspaceVault: (workspaceId: number) =>
    apiFetch<{ deleted: boolean; id: number; deleted_count: number }>(
      `/api/admin/workspaces/${workspaceId}/vault`,
      { method: "DELETE" }
    ),
  updateAdminMember: (
    memberId: number,
    payload: { name: string; username: string; role: "pm" | "member" }
  ) =>
    apiFetch<{ member: Member }>(`/api/admin/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteAdminMember: (memberId: number) =>
    apiFetch<{ deleted: boolean; id: number }>(`/api/admin/members/${memberId}`, {
      method: "DELETE",
    }),
  createAdminBulkInvites: (
    workspaceId: number,
    payload: { members: Array<{ name: string; username: string }> }
  ) =>
    apiFetch<{
      invites: Array<{ name: string; username: string; invite_code: string; expires_at: string }>;
    }>(`/api/admin/workspaces/${workspaceId}/invites/bulk`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    apiFetch<{ signedIn: boolean }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  logout: () =>
    apiFetch<{ signedOut: boolean }>("/api/auth/logout", { method: "POST" }),
  registerInvite: (payload: { invite_code: string; password: string }) =>
    apiFetch<{ registered: boolean }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resetPassword: (payload: { reset_code: string; password: string }) =>
    apiFetch<{ passwordChanged: boolean }>("/api/auth/password-reset", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createInvite: (payload: { name: string; username: string; role: "pm" | "member" }) =>
    apiFetch<{ invite_code: string; expires_at: string }>("/api/invites", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createBulkInvites: (payload: { members: Array<{ name: string; username: string }> }) =>
    apiFetch<{
      invites: Array<{ name: string; username: string; invite_code: string; expires_at: string }>;
    }>("/api/invites/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createPasswordReset: (memberId: number) =>
    apiFetch<{ reset_code: string; username: string; expires_at: string }>(
      `/api/members/${memberId}/password-reset`,
      { method: "POST" }
    ),
  getMe: () => apiFetch<MeResponse>("/api/me"),
  getMembers: () => apiFetch<{ members: Member[] }>("/api/members"),
  updateMemberRole: (memberId: number, role: "pm" | "member") =>
    apiFetch<{ member: Member }>(`/api/members/${memberId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  updateMemberProfile: (memberId: number, payload: { name: string; username: string }) =>
    apiFetch<{ member: Member }>(`/api/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deactivateMember: (memberId: number) =>
    apiFetch<{ removed: boolean; id: number }>(`/api/members/${memberId}`, {
      method: "DELETE",
    }),
  getProjects: () => apiFetch<{ projects: ProjectSummary[] }>("/api/projects"),
  getClassSchedules: () =>
    apiFetch<{ schedules: ClassSchedule[] }>("/api/class-schedules"),
  createClassSchedule: (payload: {
    matkul: string;
    weekday: number;
    start_time: string;
    start_date: string;
    end_date: string | null;
    occurrence_limit: number | null;
  }) =>
    apiFetch<{ schedule: ClassSchedule }>("/api/class-schedules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateClassSchedule: (
    id: number,
    payload: {
      matkul: string;
      weekday: number;
      start_time: string;
      start_date: string;
      end_date: string | null;
      occurrence_limit: number | null;
    }
  ) =>
    apiFetch<{ schedule: ClassSchedule }>(`/api/class-schedules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteClassSchedule: (id: number) =>
    apiFetch<{ deleted: boolean; id: number }>(`/api/class-schedules/${id}`, {
      method: "DELETE",
    }),
  createProject: (payload: {
    name: string;
    semester?: string | null;
    deadline?: string | null;
    courses?: string[];
  }) =>
    apiFetch<{ project: { id: number; name: string; semester: string | null; deadline: string | null; courses: string[] } }>(
      "/api/projects",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  deleteProject: (id: number) =>
    apiFetch<{ deleted: boolean; id: number }>(`/api/projects/${id}`, {
      method: "DELETE",
    }),
  getTasks: (params?: {
    project_id?: number;
    assignee_id?: number;
    status?: TaskStatus;
    mine?: boolean;
    overdue?: boolean;
  }) => {
    const query = new URLSearchParams();
    if (params?.project_id) query.set("project_id", String(params.project_id));
    if (params?.assignee_id) query.set("assignee_id", String(params.assignee_id));
    if (params?.status) query.set("status", params.status);
    if (params?.mine) query.set("mine", "true");
    if (params?.overdue) query.set("overdue", "true");
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return apiFetch<{ tasks: TaskItem[] }>(`/api/tasks${suffix}`);
  },
  createTask: (payload: {
    project_id: number;
    assignee_ids: number[];
    title: string;
    matkul?: string | null;
    description?: string | null;
    due_date?: string | null;
    proof_url?: string | null;
  }) =>
    apiFetch<{ task: TaskItem }>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTask: (
    id: number,
    payload: {
      status?: TaskStatus;
      proof_url?: string | null;
      title?: string;
      matkul?: string | null;
      description?: string | null;
      due_date?: string | null;
      assignee_id?: number;
      assignee_ids?: number[];
    }
  ) =>
    apiFetch<{ task: TaskItem }>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  submitTaskForReview: (id: number, proof_url?: string | null) =>
    apiFetch<{ submitted: boolean; review_status: TaskReviewStatus }>(`/api/tasks/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ action: "submit", proof_url }),
    }),
  reviewTask: (id: number, action: "approve" | "request_changes", comment?: string) =>
    apiFetch<{ reviewed: boolean; decision: "approve" | "request_changes" }>(
      `/api/tasks/${id}/review`,
      {
        method: "POST",
        body: JSON.stringify({ action, ...(comment === undefined ? {} : { comment }) }),
      }
    ),
  updateLanguagePreference: (language: "en" | "id") =>
    apiFetch<{ language: "en" | "id" }>("/api/preferences/language", {
      method: "PATCH",
      body: JSON.stringify({ language }),
    }),
  getPushSettings: (endpoint?: string) =>
    apiFetch<{ configured: boolean; public_key: string | null; device_subscribed: boolean }>(
      `/api/notifications/push-settings${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ""}`
    ),
  savePushSubscription: (subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) =>
    apiFetch<{ subscribed: boolean }>("/api/notifications/push-subscription", {
      method: "POST",
      body: JSON.stringify(subscription),
    }),
  deletePushSubscription: (endpoint: string) =>
    apiFetch<{ unsubscribed: boolean }>("/api/notifications/push-subscription", {
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    }),
  getNotifications: () =>
    apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
      "/api/notifications"
    ),
  markNotificationRead: (id: number) =>
    apiFetch<{ read: boolean }>(`/api/notifications/${id}/read`, {
      method: "PATCH",
    }),
  markAllNotificationsRead: () =>
    apiFetch<{ readAll: boolean }>("/api/notifications/read-all", {
      method: "POST",
    }),
  clearNotifications: () =>
    apiFetch<{ deleted: number; push_cleared: boolean; push_errors: string[] }>(
      "/api/notifications",
      { method: "DELETE" }
    ),
  sendTestNotification: (payload: {
    scope: "self" | "workspace" | "all";
    title?: string;
    body?: string;
  }) =>
    apiFetch<{
      total_recipients: number;
      in_app_sent: number;
      push_configured: boolean;
      push_delivered: number;
      push_failed: number;
      push_errors: string[];
    }>("/api/notifications/test", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteTask: (id: number) =>
    apiFetch<{ deleted: boolean; id: number }>(`/api/tasks/${id}`, {
      method: "DELETE",
    }),
  getProgress: () => apiFetch<ProgressResponse>("/api/progress"),
  getHelpRequests: () => apiFetch<{ requests: HelpRequest[] }>("/api/help-requests"),
  createHelpRequest: (payload: {
    recipient_id: number;
    task_id?: number | null;
    message: string;
  }) =>
    apiFetch<{ created: boolean; id: number }>("/api/help-requests", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  replyToHelpRequest: (id: number, message: string) =>
    apiFetch<{ sent: boolean }>(`/api/help-requests/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  resolveHelpRequest: (id: number) =>
    apiFetch<{ resolved: boolean }>(`/api/help-requests/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "resolved" }),
    }),
  getFiles: (params?: {
    q?: string;
    project_id?: string;
    type?: string;
    matkul?: string;
    workspace_id?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.q?.trim()) query.set("q", params.q.trim());
    if (params?.workspace_id) query.set("workspace_id", params.workspace_id);
    if (params?.project_id && params.project_id !== "all") {
      query.set("project_id", params.project_id);
    }
    if (params?.type && params.type !== "all") {
      query.set("type", params.type);
    }
    if (params?.matkul && params.matkul !== "all") {
      query.set("matkul", params.matkul);
    }
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return apiFetch<{ files: VaultFile[] }>(`/api/files${suffix}`);
  },
  createFile: (payload: {
    workspace_id?: number;
    project_id?: number | null;
    title: string;
    matkul?: string | null;
    description?: string | null;
    type?: string | null;
    drive_url?: string | null;
    repo_url?: string | null;
  }) =>
    apiFetch<{ file: VaultFile }>("/api/files", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateFile: (
    id: number,
    payload: {
      project_id?: number | null;
      title?: string;
      matkul?: string | null;
      description?: string | null;
      type?: string | null;
      drive_url?: string | null;
      repo_url?: string | null;
    }
  ) =>
    apiFetch<{ file: VaultFile }>(`/api/files/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteFile: (id: number) =>
    apiFetch<{ deleted: boolean; id: number }>(`/api/files/${id}`, {
      method: "DELETE",
    }),
};
