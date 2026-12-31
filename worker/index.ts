import { Hono } from "hono";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { isLocalRequest, requirePM, requireTeamMember } from "./auth.ts";
import type {
  AppVariables,
  ClassScheduleRow,
  Env,
  FileRow,
  HelpRequestMessageRow,
  HelpRequestRow,
  Member,
  MemberProgress,
  Project,
  ProjectProgress,
  TaskRow,
} from "./types.ts";
import { computeProgressLabel, enrichTask } from "./utils.ts";
import { createOpaqueToken, hashOpaqueToken, hashPassword, verifyPassword } from "./passwords.ts";
import {
  createFileSchema,
  createProjectSchema,
  createTaskSchema,
  classScheduleSchema,
  createHelpRequestSchema,
  helpRequestMessageSchema,
  languagePreferenceSchema,
  parsePositiveIntId,
  pushSubscriptionSchema,
  taskReviewSchema,
  usernameSchema,
  updateMemberProfileSchema,
  updateFileSchema,
  updateTaskSchema,
} from "./validation.ts";
import { z } from "zod";
import { buildPushPayload, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";

export const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use(
  "/api/*",
  cors({
    origin: (origin, c) => {
      if (!origin) return "";
      try {
        const requestOrigin = new URL(c.req.url);
        const callerOrigin = new URL(origin);
        if (requestOrigin.origin === callerOrigin.origin) return origin;
        if (
          isLocalRequest(requestOrigin.origin) &&
          isLocalRequest(callerOrigin.origin)
        ) {
          return origin;
        }
      } catch {
        return "";
      }
      return "";
    },
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Dev-Email", "Cf-Access-Jwt-Assertion"],
    credentials: true,
  })
);

app.get("/api/health", (c) => c.json({ status: "ok" }));

const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());
const passwordSchema = z.string().min(12, "Password must be at least 12 characters").max(256);
const workspaceSetupSchema = z.object({
  workspace_name: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  username: usernameSchema.optional(),
  email: emailSchema.optional(),
  password: passwordSchema,
  initial_members: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    username: usernameSchema,
  })).max(10).optional(),
}).refine((data) => Boolean(data.username || data.email), {
  message: "Username is required",
}).refine((data) => {
  const usernames = data.initial_members?.map((person) => person.username) ?? [];
  return new Set(usernames).size === usernames.length
    && !usernames.includes((data.username ?? data.email ?? "").toLowerCase());
}, { message: "Each setup username must be unique." })
  .transform((data) => ({ ...data, username: (data.username ?? data.email ?? "").toLowerCase() }));
const inviteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  username: usernameSchema.optional(),
  email: emailSchema.optional(),
  role: z.enum(["pm", "member"]).default("member"),
}).refine((data) => Boolean(data.username || data.email), {
  message: "Username is required",
}).transform((data) => ({ ...data, username: (data.username ?? data.email ?? "").toLowerCase() }));
const loginSchema = z.object({
  username: z.string().trim().min(1).max(254).optional(),
  email: emailSchema.optional(),
  password: z.string().min(1).max(256),
}).refine((data) => Boolean(data.username || data.email), {
  message: "Username is required",
}).transform((data) => ({ ...data, username: (data.username ?? data.email ?? "").toLowerCase() }));
const registerSchema = z.object({
  invite_code: z.string().trim().min(20).max(200),
  password: passwordSchema,
});
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_BLOCK_MS = 10 * 60 * 1000;
let dummyPasswordHash: Promise<string> | null = null;

function sessionCookie(token: string, requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `teampulse_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

function clearSessionCookie(requestUrl: string): string {
  const secure = new URL(requestUrl).protocol === "https:" ? "; Secure" : "";
  return `teampulse_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

async function setNewSession(c: Context<{ Bindings: Env; Variables: AppVariables }>, memberId: number) {
  const token = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO sessions (token_hash, member_id, expires_at) VALUES (?, ?, ?)"
  )
    .bind(await hashOpaqueToken(token), memberId, expiresAt)
    .run();
  c.header("Set-Cookie", sessionCookie(token, c.req.url));
}

type TaskAssignee = { id: number; name: string; email: string };

async function loadTaskAssignees(
  DB: D1Database,
  workspaceId: number
): Promise<Map<number, TaskAssignee[]>> {
  const rows = await DB.prepare(
    `SELECT ta.task_id, m.id, m.name, m.email
     FROM task_assignees ta
     INNER JOIN tasks t ON t.id = ta.task_id
     INNER JOIN projects p ON p.id = t.project_id
     INNER JOIN members m ON m.id = ta.member_id
     WHERE p.workspace_id = ?
     ORDER BY m.name COLLATE NOCASE ASC`
  )
    .bind(workspaceId)
    .all<{ task_id: number; id: number; name: string; email: string }>();
  const map = new Map<number, TaskAssignee[]>();
  for (const row of rows.results) {
    const list = map.get(row.task_id) ?? [];
    list.push({ id: row.id, name: row.name, email: row.email });
    map.set(row.task_id, list);
  }
  return map;
}

function enrichTaskWithAssignees(
  row: TaskRow,
  assigneesByTask: Map<number, TaskAssignee[]>,
  now = new Date()
) {
  const assignees = assigneesByTask.get(row.id) ?? [{
    id: row.assignee_id,
    name: row.assignee_name ?? "",
    email: row.assignee_email ?? "",
  }];
  return {
    ...enrichTask(row, now),
    assignee_name: assignees.map((assignee) => assignee.name).join(", "),
    assignee_email: assignees.map((assignee) => assignee.email).join(", "),
    assignee_ids: assignees.map((assignee) => assignee.id),
    assignee_names: assignees.map((assignee) => assignee.name),
  };
}

function taskProofVaultUpsert(
  DB: D1Database,
  taskId: number,
  workspaceId: number,
  uploadedBy: number,
  reviewRequestedAt?: string
) {
  const requestGate = reviewRequestedAt ? "AND t.review_requested_at = ?" : "";
  const bindings: Array<number | string> = [uploadedBy, taskId, workspaceId];
  if (reviewRequestedAt) bindings.push(reviewRequestedAt);
  return DB.prepare(
    `INSERT INTO files (
       workspace_id, project_id, uploaded_by, title, matkul, type,
       drive_url, repo_url, task_id
     )
     SELECT p.workspace_id, t.project_id, ?, t.title, t.matkul, 'Other',
            t.proof_url, NULL, t.id
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     WHERE t.id = ? AND p.workspace_id = ? AND t.proof_url IS NOT NULL ${requestGate}
     ON CONFLICT(task_id) DO UPDATE SET
       workspace_id = excluded.workspace_id,
       project_id = excluded.project_id,
       uploaded_by = excluded.uploaded_by,
       title = excluded.title,
       matkul = excluded.matkul,
       type = excluded.type,
       drive_url = excluded.drive_url,
       repo_url = excluded.repo_url`
  ).bind(...bindings);
}

interface StoredPushSubscription {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface PushNotice {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

function getVapidKeys(env: Env): VapidKeys | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    return null;
  }
  return {
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
}

async function sendPushToMember(
  env: Env,
  memberId: number,
  notice: PushNotice
): Promise<boolean> {
  const vapid = getVapidKeys(env);
  if (!vapid) return false;

  const subscriptions = await env.DB.prepare(
    "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE member_id = ?"
  ).bind(memberId).all<StoredPushSubscription>();
  let delivered = false;
  let failed = false;

  for (const stored of subscriptions.results) {
    try {
      const subscription: PushSubscription = {
        endpoint: stored.endpoint,
        expirationTime: null,
        keys: { p256dh: stored.p256dh, auth: stored.auth },
      };
      const payload = await buildPushPayload({
        data: JSON.stringify(notice),
        options: { ttl: 60 * 60 },
      }, subscription, vapid);
      const response = await fetch(subscription.endpoint, { ...payload, redirect: "error" });
      if (response.status === 404 || response.status === 410) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(stored.id).run();
        continue;
      }
      if (!response.ok) {
        failed = true;
        console.error("Push service rejected a notification", memberId, response.status);
        continue;
      }
      delivered = true;
    } catch {
      failed = true;
      console.error("A push subscription could not be reached", memberId);
    }
  }
  if (!delivered && failed) throw new Error("Push delivery failed for all subscriptions.");
  return delivered;
}

function localizedReviewNotice(
  language: "en" | "id" | null | undefined,
  approved: boolean,
  taskId: number,
  taskTitle: string,
  comment: string | null
): PushNotice {
  if (language === "en") {
    return {
      title: approved ? "Task approved" : "Changes requested",
      body: approved
        ? `"${taskTitle}" was approved and marked done.`
        : `Please update "${taskTitle}". PM note: ${comment ?? ""}`,
      url: `/?tab=my-tasks&task_id=${taskId}`,
    };
  }
  return {
    title: approved ? "Tugas disetujui" : "Perlu perbaikan",
    body: approved
      ? `Tugas "${taskTitle}" disetujui dan ditandai selesai.`
      : `Mohon perbaiki tugas "${taskTitle}". Catatan PM: ${comment ?? ""}`,
    url: `/?tab=my-tasks&task_id=${taskId}`,
  };
}

async function sendReviewNotice(
  env: Env,
  taskId: number,
  taskTitle: string,
  reviewerId: number,
  approved: boolean,
  comment: string | null
): Promise<void> {
  const assignees = await env.DB.prepare(
    `SELECT DISTINCT m.id, m.preferred_language
     FROM task_assignees ta
     INNER JOIN members m ON m.id = ta.member_id
     WHERE ta.task_id = ? AND m.id != ? AND m.is_active = 1`
  ).bind(taskId, reviewerId).all<{
    id: number;
    preferred_language: "en" | "id" | null;
  }>();

  for (const assignee of assignees.results) {
    try {
      await sendPushToMember(
        env,
        assignee.id,
        localizedReviewNotice(assignee.preferred_language, approved, taskId, taskTitle, comment)
      );
    } catch (error) {
      console.error(
        "Task review notification failed",
        taskId,
        assignee.id,
        error instanceof Error ? error.message : "Unexpected push error"
      );
    }
  }
}

function jakartaDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

export function tomorrowJakarta(now: Date): string {
  const today = jakartaDate(now);
  const midnightJakarta = Date.parse(`${today}T00:00:00+07:00`);
  return jakartaDate(new Date(midnightJakarta + 24 * 60 * 60 * 1000));
}

export async function sendDeadlineReminders(env: Env, now = new Date()): Promise<void> {
  if (!getVapidKeys(env)) return;
  const localHour = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now));
  if (localHour !== 9) return;

  const dueDate = tomorrowJakarta(now);
  const recipients = await env.DB.prepare(
    `SELECT DISTINCT t.id AS task_id, t.title, m.id AS member_id, m.preferred_language
     FROM tasks t
     INNER JOIN task_assignees ta ON ta.task_id = t.id
     INNER JOIN members m ON m.id = ta.member_id
     INNER JOIN push_subscriptions ps ON ps.member_id = m.id
     WHERE t.due_date = ? AND t.status != 'done'
       AND COALESCE(t.review_status, '') != 'pending' AND m.is_active = 1`
  ).bind(dueDate).all<{
    task_id: number;
    title: string;
    member_id: number;
    preferred_language: "en" | "id" | null;
  }>();

  for (const recipient of recipients.results) {
    const exists = await env.DB.prepare(
      "SELECT 1 AS sent FROM notification_deliveries WHERE task_id = ? AND member_id = ? AND kind = 'deadline_h1' AND due_date = ?"
    ).bind(recipient.task_id, recipient.member_id, dueDate).first<{ sent: number }>();
    if (exists) continue;

    try {
      const notice = recipient.preferred_language === "en"
        ? {
            title: "Deadline tomorrow",
            body: `"${recipient.title}" is due tomorrow. You still have time to make progress.`,
            url: `/?tab=my-tasks&task_id=${recipient.task_id}`,
          }

        : {
            title: "Tenggat besok",
            body: `Tugas "${recipient.title}" jatuh tempo besok. Masih ada waktu untuk mengerjakannya.`,
            url: `/?tab=my-tasks&task_id=${recipient.task_id}`,
          };
      if (await sendPushToMember(env, recipient.member_id, notice)) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO notification_deliveries (task_id, member_id, kind, due_date, sent_at) VALUES (?, ?, 'deadline_h1', ?, ?)"
        ).bind(recipient.task_id, recipient.member_id, dueDate, now.toISOString()).run();
      }
    } catch (error) {
      console.error(
        "Deadline reminder failed",
        recipient.task_id,
        recipient.member_id,
        error instanceof Error ? error.message : "Unexpected push error"
      );
    }
  }
}

function addIsoDays(date: string, days: number): string {
  const timestamp = Date.parse(`${date}T00:00:00.000Z`) + days * 24 * 60 * 60 * 1000;
  return new Date(timestamp).toISOString().slice(0, 10);
}

function classScheduleOccursOn(schedule: ClassScheduleRow, date: string): boolean {
  const start = Date.parse(`${schedule.start_date}T00:00:00.000Z`);
  const target = Date.parse(`${date}T00:00:00.000Z`);
  const startWeekday = new Date(start).getUTCDay();
  const firstOffset = (schedule.weekday - startWeekday + 7) % 7;
  const first = start + firstOffset * 24 * 60 * 60 * 1000;
  const daysAfterFirst = (target - first) / (24 * 60 * 60 * 1000);
  if (daysAfterFirst < 0 || daysAfterFirst % 7 !== 0) return false;
  if (schedule.end_date && date > schedule.end_date) return false;
  const meetingNumber = daysAfterFirst / 7 + 1;
  return schedule.occurrence_limit === null || meetingNumber <= schedule.occurrence_limit;
}

export async function sendClassAttendanceReminders(env: Env, now = new Date()): Promise<void> {
  if (!getVapidKeys(env)) return;
  const parts = new Map(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now).map((part) => [part.type, part.value])
  );
  const today = `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
  const currentMinute = Number(parts.get("hour")) * 60 + Number(parts.get("minute"));
  const yesterday = addIsoDays(today, -1);
  const schedules = await env.DB.prepare(
    `SELECT id, workspace_id, matkul, weekday, start_time, start_date,
            end_date, occurrence_limit, updated_at
     FROM class_schedules
     WHERE start_date <= ? AND (end_date IS NULL OR end_date >= ?)`
  ).bind(today, yesterday).all<ClassScheduleRow>();

  for (const schedule of schedules.results) {
    const [hour, minute] = schedule.start_time.split(":").map(Number);
    const startMinute = hour * 60 + minute;
    const reminderMinute = (startMinute + 30) % (24 * 60);
    if (reminderMinute !== currentMinute) continue;

    const occurrenceDate = startMinute + 30 >= 24 * 60 ? yesterday : today;
    if (!classScheduleOccursOn(schedule, occurrenceDate)) continue;

    const recipients = await env.DB.prepare(
      `SELECT m.id, m.preferred_language
       FROM members m
       INNER JOIN push_subscriptions ps ON ps.member_id = m.id
       WHERE m.workspace_id = ? AND m.is_active = 1`
    ).bind(schedule.workspace_id).all<{
      id: number;
      preferred_language: "en" | "id" | null;
    }>();

    for (const recipient of recipients.results) {
      const alreadySent = await env.DB.prepare(
        "SELECT 1 AS sent FROM class_notification_deliveries WHERE schedule_id = ? AND member_id = ? AND occurrence_date = ?"
      ).bind(schedule.id, recipient.id, occurrenceDate).first<{ sent: number }>();
      if (alreadySent) continue;

      try {
        const notice = recipient.preferred_language === "en"
          ? {
              title: "Class attendance reminder",
              body: `Your ${schedule.matkul} class started 30 minutes ago. Remember to check in.`,
              url: `/?tab=calendar&date=${occurrenceDate}`,
              tag: `class-attendance:${schedule.id}:${occurrenceDate}`,
            }
          : {
              title: "Pengingat presensi kelas",
              body: `Kelas ${schedule.matkul} sudah dimulai 30 menit lalu. Jangan lupa presensi.`,
              url: `/?tab=calendar&date=${occurrenceDate}`,
              tag: `class-attendance:${schedule.id}:${occurrenceDate}`,
            };
        if (await sendPushToMember(env, recipient.id, notice)) {
          await env.DB.prepare(
            "INSERT OR IGNORE INTO class_notification_deliveries (schedule_id, member_id, occurrence_date, sent_at) VALUES (?, ?, ?, ?)"
          ).bind(schedule.id, recipient.id, occurrenceDate, now.toISOString()).run();
        }
      } catch (error) {
        console.error(
          "Class attendance notification failed",
          schedule.id,
          recipient.id,
          error instanceof Error ? error.message : "Unexpected push error"
        );
      }
    }
  }
}

async function retainNotificationExecution(
  context: Context<{ Bindings: Env; Variables: AppVariables }>,
  notification: Promise<void>
): Promise<void> {
  try {
    context.executionCtx.waitUntil(notification);
  } catch (error) {
    if (error instanceof Error && error.message === "This context has no ExecutionContext") {
      await notification;
      return;
    }
    throw error;
  }
}

const publicApi = new Hono<{ Bindings: Env; Variables: AppVariables }>();

publicApi.get("/setup/status", async (c) => {
  const initialized = await c.env.DB.prepare(
    "SELECT 1 AS initialized FROM workspace_setup LIMIT 1"
  ).first<{ initialized: number }>();
  return c.json({ needsSetup: !initialized });
});

publicApi.post("/setup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = workspaceSetupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid setup details" }, 400);
  }

  const { workspace_name, name, username, password, initial_members = [] } = parsed.data;
  const existing = await c.env.DB.prepare(
    "SELECT id FROM members WHERE username = ? COLLATE NOCASE"
  )
    .bind(username)
    .first<{ id: number }>();
  if (existing) return c.json({ error: "That username is already in use." }, 409);

  const passwordHash = await hashPassword(password);
  const workspaceId = crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff || 1;
  const sessionToken = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const tokenHash = await hashOpaqueToken(sessionToken);
  const inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const invites = await Promise.all(initial_members.map(async (person) => {
    const invite_code = createOpaqueToken();
    return { ...person, invite_code, token_hash: await hashOpaqueToken(invite_code) };
  }));
  try {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO workspaces (id, name) VALUES (?, ?)").bind(workspaceId, workspace_name),
      c.env.DB.prepare(
        "INSERT INTO members (name, email, username, role, workspace_id, password_hash) VALUES (?, ?, ?, 'pm', ?, ?)"
      ).bind(name, username, username, workspaceId, passwordHash),
      c.env.DB.prepare("INSERT INTO workspace_setup (workspace_id) VALUES (?)").bind(workspaceId),
      c.env.DB.prepare(
        `INSERT INTO sessions (token_hash, member_id, expires_at)
         SELECT ?, id, ? FROM members WHERE username = ? AND workspace_id = ?`
      ).bind(tokenHash, expiresAt, username, workspaceId),
      ...invites.map((invite) => c.env.DB.prepare(
        `INSERT INTO member_invites (token_hash, workspace_id, name, email, username, role, expires_at)
         VALUES (?, ?, ?, ?, ?, 'member', ?)`
      ).bind(
        invite.token_hash,
        workspaceId,
        invite.name,
        invite.username,
        invite.username,
        inviteExpiresAt
      )),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|constraint/i.test(message)) {
      return c.json({ error: "That username is already in use or the workspace could not be created." }, 409);
    }
    throw error;
  }

  c.header("Set-Cookie", sessionCookie(sessionToken, c.req.url));
  return c.json({
    created: true,
    workspace_id: workspaceId,
    invites: invites.map(({ name: inviteName, username: inviteUsername, invite_code }) => ({
      name: inviteName,
      username: inviteUsername,
      invite_code,
      expires_at: inviteExpiresAt,
    })),
  }, 201);
});

publicApi.post("/auth/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Invalid username or password." }, 400);

  const attemptKey = await hashOpaqueToken(
    `${parsed.data.username}:${c.req.header("CF-Connecting-IP") ?? "local"}`
  );
  const now = new Date();
  const nowIso = now.toISOString();
  const priorAttempt = await c.env.DB.prepare(
    "SELECT attempts, window_started_at, blocked_until FROM login_attempts WHERE key_hash = ?"
  )
    .bind(attemptKey)
    .first<{ attempts: number; window_started_at: string; blocked_until: string | null }>();
  if (priorAttempt?.blocked_until && priorAttempt.blocked_until > nowIso) {
    return c.json({ error: "Too many sign-in attempts. Try again in a few minutes." }, 429);
  }

  const member = await c.env.DB.prepare(
    "SELECT id, password_hash FROM members WHERE is_active = 1 AND (username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE) LIMIT 1"
  )
    .bind(parsed.data.username, parsed.data.username)
    .first<{ id: number; password_hash: string | null }>();
  const valid = member?.password_hash
    ? await verifyPassword(parsed.data.password, member.password_hash)
    : await verifyPassword(
        parsed.data.password,
        await (dummyPasswordHash ??= hashPassword("nonexistent-account-password"))
      );
  if (!member || !valid) {
    const windowStartedAt = new Date(now.getTime() - LOGIN_WINDOW_MS).toISOString();
    const blockedUntil = new Date(now.getTime() + LOGIN_BLOCK_MS).toISOString();
    await c.env.DB.prepare(
      `INSERT INTO login_attempts (key_hash, attempts, window_started_at, blocked_until)
       VALUES (?, 1, ?, NULL)
       ON CONFLICT(key_hash) DO UPDATE SET
         attempts = CASE
           WHEN login_attempts.window_started_at <= ? THEN 1
           ELSE login_attempts.attempts + 1
         END,
         window_started_at = CASE
           WHEN login_attempts.window_started_at <= ? THEN excluded.window_started_at
           ELSE login_attempts.window_started_at
         END,
         blocked_until = CASE
           WHEN (CASE
             WHEN login_attempts.window_started_at <= ? THEN 1
             ELSE login_attempts.attempts + 1
           END) >= ? THEN ?
           ELSE login_attempts.blocked_until
         END`
    )
      .bind(
        attemptKey,
        nowIso,
        windowStartedAt,
        windowStartedAt,
        windowStartedAt,
        LOGIN_ATTEMPT_LIMIT,
        blockedUntil
      )
      .run();
    return c.json({ error: "Username or password is incorrect." }, 401);
  }

  await c.env.DB.prepare("DELETE FROM login_attempts WHERE key_hash = ?")
    .bind(attemptKey)
    .run();
  await setNewSession(c, member.id);
  return c.json({ signedIn: true });
});

publicApi.post("/auth/logout", async (c) => {
  const cookie = c.req.header("Cookie") ?? "";
  const sessionToken = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("teampulse_session="))
    ?.slice("teampulse_session=".length);
  if (sessionToken) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashOpaqueToken(sessionToken))
      .run();
  }
  c.header("Set-Cookie", clearSessionCookie(c.req.url));
  return c.json({ signedOut: true });
});

publicApi.post("/auth/register", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid invite details" }, 400);
  }

  const tokenHash = await hashOpaqueToken(parsed.data.invite_code);
  const invite = await c.env.DB.prepare(
    "SELECT workspace_id, name, email, username, role FROM member_invites WHERE token_hash = ? AND expires_at > ?"
  )
    .bind(tokenHash, new Date().toISOString())
    .first<{ workspace_id: number; name: string; email: string; username: string | null; role: "pm" | "member" }>();
  if (!invite) return c.json({ error: "Invite code is invalid or expired." }, 400);

  const sessionToken = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  try {
    const results = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO members (name, email, username, role, workspace_id, password_hash)
         SELECT name, email, username, role, workspace_id, ?
         FROM member_invites
         WHERE token_hash = ? AND expires_at > ?`
      ).bind(await hashPassword(parsed.data.password), tokenHash, new Date().toISOString()),
      c.env.DB.prepare(
        "DELETE FROM member_invites WHERE token_hash = ? AND expires_at > ?"
      ).bind(tokenHash, new Date().toISOString()),
      c.env.DB.prepare(
        `INSERT INTO sessions (token_hash, member_id, expires_at)
         SELECT ?, id, ? FROM members WHERE email = ? AND workspace_id = ?`
      ).bind(await hashOpaqueToken(sessionToken), expiresAt, invite.email, invite.workspace_id),
    ]);
    if (!results[0]?.meta.changes || !results[1]?.meta.changes) {
      return c.json({ error: "Invite code is invalid or already used." }, 409);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|constraint/i.test(message)) {
      return c.json({ error: "This account already exists or the invite was already used." }, 409);
    }
    throw error;
  }

  c.header("Set-Cookie", sessionCookie(sessionToken, c.req.url));
  return c.json({ registered: true }, 201);
});

publicApi.post("/auth/password-reset", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    reset_code: z.string().trim().min(20).max(200),
    password: passwordSchema,
  }).safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid reset details" }, 400);
  }

  const tokenHash = await hashOpaqueToken(parsed.data.reset_code);
  const resetTime = new Date().toISOString();
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      "DELETE FROM sessions WHERE member_id IN (SELECT member_id FROM password_resets WHERE token_hash = ? AND expires_at > ?)"
    ).bind(tokenHash, resetTime),
    c.env.DB.prepare(
      `UPDATE members
       SET password_hash = ?
       WHERE id IN (
         SELECT member_id FROM password_resets
         WHERE token_hash = ? AND expires_at > ?
       )`
    ).bind(await hashPassword(parsed.data.password), tokenHash, resetTime),
    c.env.DB.prepare(
      "DELETE FROM password_resets WHERE token_hash = ? AND expires_at > ?"
    ).bind(tokenHash, resetTime),
  ]);
  if (!results[1]?.meta.changes || !results[2]?.meta.changes) {
    return c.json({ error: "Reset link is invalid, expired, or already used." }, 400);
  }
  return c.json({ passwordChanged: true });
});

// All team API routes require an authenticated member scoped to their workspace.
const api = new Hono<{ Bindings: Env; Variables: AppVariables }>();
api.use("*", requireTeamMember);

api.post("/invites", requirePM, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid invite" }, 400);

  const member = c.get("member");
  const existingMember = await c.env.DB.prepare(
    "SELECT id FROM members WHERE username = ? COLLATE NOCASE"
  )
    .bind(parsed.data.username)
    .first<{ id: number }>();
  if (existingMember) {
    return c.json({ error: "That username already has an account." }, 409);
  }

  const pendingInvite = await c.env.DB.prepare(
    "SELECT workspace_id FROM member_invites WHERE username = ? COLLATE NOCASE"
  )
    .bind(parsed.data.username)
    .first<{ workspace_id: number }>();
  if (pendingInvite && pendingInvite.workspace_id !== member.workspace_id) {
    return c.json({ error: "That username already has a pending invite." }, 409);
  }

  const code = createOpaqueToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO member_invites (token_hash, workspace_id, name, email, username, role, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       token_hash = excluded.token_hash,
       workspace_id = excluded.workspace_id,
       name = excluded.name,
       username = excluded.username,
       role = excluded.role,
       expires_at = excluded.expires_at`
  )
    .bind(
      await hashOpaqueToken(code),
      member.workspace_id,
      parsed.data.name,
      parsed.data.username,
      parsed.data.username,
      parsed.data.role,
      expiresAt
    )
    .run();
  return c.json({ invite_code: code, expires_at: expiresAt }, 201);
});

api.post("/members/:id/password-reset", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid member id" }, 400);
  const currentMember = c.get("member");
  const target = await c.env.DB.prepare(
    "SELECT id, username, email FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<{ id: number; username: string | null; email: string }>();
  if (!target) return c.json({ error: "Member not found" }, 404);

  const code = createOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO password_resets (member_id, token_hash, expires_at)
     VALUES (?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`
  )
    .bind(id, await hashOpaqueToken(code), expiresAt)
    .run();
  return c.json({
    reset_code: code,
    username: target.username ?? target.email,
    expires_at: expiresAt,
  }, 201);
});

// GET /api/me
api.get("/me", async (c) => {
  const member = c.get("member");
  const authMode = c.get("authMode");
  const workspace = await c.env.DB.prepare("SELECT name FROM workspaces WHERE id = ?")
    .bind(member.workspace_id)
    .first<{ name: string }>();

  const extra: { devMembers?: Member[]; workspace_name?: string } = {
    workspace_name: workspace?.name,
  };
  if (authMode === "dev") {
    const rows = await c.env.DB.prepare(
      "SELECT id, name, email, username, role, workspace_id, preferred_language FROM members WHERE workspace_id = ? AND is_active = 1 ORDER BY CASE WHEN role = 'pm' THEN 0 ELSE 1 END, name ASC"
    ).bind(member.workspace_id).all<Member>();
    extra.devMembers = rows.results;
  }

  return c.json({ member, authMode, ...extra });
});

api.patch("/preferences/language", async (c) => {
  const parsed = languagePreferenceSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid language preference." }, 400);
  }
  const member = c.get("member");
  await c.env.DB.prepare(
    "UPDATE members SET preferred_language = ? WHERE id = ? AND workspace_id = ? AND is_active = 1"
  ).bind(parsed.data.language, member.id, member.workspace_id).run();
  return c.json({ language: parsed.data.language });
});

api.get("/notifications/push-settings", async (c) => {
  const member = c.get("member");
  const subscription = await c.env.DB.prepare(
    "SELECT 1 AS subscribed FROM push_subscriptions WHERE member_id = ? LIMIT 1"
  ).bind(member.id).first<{ subscribed: number }>();
  return c.json({
    configured: Boolean(getVapidKeys(c.env)),
    public_key: c.env.VAPID_PUBLIC_KEY ?? null,
    subscribed: Boolean(subscription),
  });
});

api.post("/notifications/push-subscription", async (c) => {
  if (!getVapidKeys(c.env)) {
    return c.json({ error: "Push notifications are not configured on the server." }, 503);
  }
  const parsed = pushSubscriptionSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid push subscription." }, 400);
  }
  const member = c.get("member");
  const { endpoint, keys } = parsed.data;
  const result = await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       member_id = excluded.member_id, p256dh = excluded.p256dh,
       auth = excluded.auth, updated_at = excluded.updated_at
     WHERE push_subscriptions.member_id = excluded.member_id`
  ).bind(member.id, endpoint, keys.p256dh, keys.auth, new Date().toISOString()).run();
  if (!result.meta.changes) {
    return c.json({ error: "This push subscription belongs to another member." }, 409);
  }
  return c.json({ subscribed: true }, 201);
});

api.delete("/notifications/push-subscription", async (c) => {
  const parsed = z.object({
    endpoint: z.string().url().max(2048).refine((value) => new URL(value).protocol === "https:"),
  }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid push endpoint." }, 400);
  }
  const member = c.get("member");
  await c.env.DB.prepare(
    "DELETE FROM push_subscriptions WHERE endpoint = ? AND member_id = ?"
  ).bind(parsed.data.endpoint, member.id).run();
  return c.json({ unsubscribed: true });
});

api.get("/class-schedules", async (c) => {
  const member = c.get("member");
  const schedules = await c.env.DB.prepare(
    `SELECT id, workspace_id, matkul, weekday, start_time, start_date,
            end_date, occurrence_limit, updated_at
     FROM class_schedules WHERE workspace_id = ?
     ORDER BY weekday, start_time, matkul COLLATE NOCASE`
  ).bind(member.workspace_id).all<ClassScheduleRow>();
  return c.json({ schedules: schedules.results });
});

api.post("/class-schedules", requirePM, async (c) => {
  const parsed = classScheduleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid class schedule." }, 400);
  }

  const member = c.get("member");
  const now = new Date().toISOString();
  const { matkul, weekday, start_time, start_date, end_date, occurrence_limit } = parsed.data;
  const result = await c.env.DB.prepare(
    `INSERT INTO class_schedules (
       workspace_id, matkul, weekday, start_time, start_date,
       end_date, occurrence_limit, created_by, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    member.workspace_id,
    matkul,
    weekday,
    start_time,
    start_date,
    end_date,
    occurrence_limit,
    member.id,
    now,
    now
  ).run();
  const schedule = await c.env.DB.prepare(
    `SELECT id, workspace_id, matkul, weekday, start_time, start_date,
            end_date, occurrence_limit, updated_at
     FROM class_schedules WHERE id = ? AND workspace_id = ?`
  ).bind(Number(result.meta.last_row_id), member.workspace_id).first<ClassScheduleRow>();
  return c.json({ schedule }, 201);
});

api.patch("/class-schedules/:id", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid class schedule id." }, 400);
  const parsed = classScheduleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid class schedule." }, 400);
  }
  const member = c.get("member");
  const { matkul, weekday, start_time, start_date, end_date, occurrence_limit } = parsed.data;
  const result = await c.env.DB.prepare(
    `UPDATE class_schedules
     SET matkul = ?, weekday = ?, start_time = ?, start_date = ?,
         end_date = ?, occurrence_limit = ?, updated_at = ?
     WHERE id = ? AND workspace_id = ?`
  ).bind(
    matkul,
    weekday,
    start_time,
    start_date,
    end_date,
    occurrence_limit,
    new Date().toISOString(),
    id,
    member.workspace_id
  ).run();
  if (!result.meta.changes) return c.json({ error: "Class schedule not found." }, 404);
  const schedule = await c.env.DB.prepare(
    `SELECT id, workspace_id, matkul, weekday, start_time, start_date,
            end_date, occurrence_limit, updated_at
     FROM class_schedules WHERE id = ? AND workspace_id = ?`
  ).bind(id, member.workspace_id).first<ClassScheduleRow>();
  return c.json({ schedule });
});

api.delete("/class-schedules/:id", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid class schedule id." }, 400);
  const member = c.get("member");
  const result = await c.env.DB.prepare(
    "DELETE FROM class_schedules WHERE id = ? AND workspace_id = ?"
  ).bind(id, member.workspace_id).run();
  if (!result.meta.changes) return c.json({ error: "Class schedule not found." }, 404);
  return c.json({ deleted: true, id });
});

// GET /api/members
api.get("/members", async (c) => {
  const member = c.get("member");
  const rows = await c.env.DB.prepare(
    "SELECT id, name, email, username, role, workspace_id, preferred_language FROM members WHERE workspace_id = ? AND is_active = 1 ORDER BY CASE WHEN role = 'pm' THEN 0 ELSE 1 END, name ASC"
  ).bind(member.workspace_id).all<Member>();
  return c.json({ members: rows.results });
});

api.patch("/members/:id/role", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid member id" }, 400);
  const parsed = z.object({ role: z.enum(["pm", "member"]) }).safeParse(
    await c.req.json().catch(() => null)
  );
  if (!parsed.success) return c.json({ error: "Role must be pm or member." }, 400);

  const currentMember = c.get("member");
  const target = await c.env.DB.prepare(
    "SELECT id, name, email, username, role, workspace_id FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<Member>();
  if (!target) return c.json({ error: "Member not found." }, 404);

  if (parsed.data.role === "member" && target.role === "pm") {
    const result = await c.env.DB.prepare(
      `UPDATE members SET role = 'member'
       WHERE id = ? AND workspace_id = ? AND role = 'pm'
         AND is_active = 1
         AND (SELECT COUNT(*) FROM members WHERE workspace_id = ? AND role = 'pm' AND is_active = 1) > 1`
    )
      .bind(id, currentMember.workspace_id, currentMember.workspace_id)
      .run();
    if (!result.meta.changes) {
      return c.json({ error: "The workspace must keep at least one PM." }, 409);
    }
  } else {
    await c.env.DB.prepare("UPDATE members SET role = ? WHERE id = ? AND workspace_id = ? AND is_active = 1")
      .bind(parsed.data.role, id, currentMember.workspace_id)
      .run();
  }

  const updated = await c.env.DB.prepare(
    "SELECT id, name, email, username, role, workspace_id FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<Member>();
  return c.json({ member: updated });
});

api.patch("/members/:id", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid member id" }, 400);
  const parsed = updateMemberProfileSchema.safeParse(
    await c.req.json().catch(() => null)
  );
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid member profile." },
      400
    );
  }

  const currentMember = c.get("member");
  const target = await c.env.DB.prepare(
    "SELECT id FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<{ id: number }>();
  if (!target) return c.json({ error: "Member not found." }, 404);

  const conflict = await c.env.DB.prepare(
    `SELECT id FROM members
     WHERE username = ? COLLATE NOCASE AND id != ?
     UNION ALL
     SELECT 0 AS id FROM member_invites WHERE username = ? COLLATE NOCASE
     LIMIT 1`
  )
    .bind(parsed.data.username, id, parsed.data.username)
    .first<{ id: number }>();
  if (conflict) return c.json({ error: "That username is already in use." }, 409);

  try {
    await c.env.DB.prepare(
      "UPDATE members SET name = ?, username = ? WHERE id = ? AND workspace_id = ? AND is_active = 1"
    )
      .bind(parsed.data.name, parsed.data.username, id, currentMember.workspace_id)
      .run();
  } catch (error) {
    if (error instanceof Error && /unique constraint/i.test(error.message)) {
      return c.json({ error: "That username is already in use." }, 409);
    }
    throw error;
  }

  const updated = await c.env.DB.prepare(
    "SELECT id, name, email, username, role, workspace_id FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<Member>();
  return c.json({ member: updated });
});

api.delete("/members/:id", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid member id" }, 400);

  const currentMember = c.get("member");
  if (id === currentMember.id) {
    return c.json({ error: "You cannot remove your own account." }, 409);
  }

  const target = await c.env.DB.prepare(
    "SELECT id, role FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(id, currentMember.workspace_id)
    .first<{ id: number; role: "pm" | "member" }>();
  if (!target) return c.json({ error: "Member not found." }, 404);

  const result = await c.env.DB.prepare(
    `UPDATE members SET is_active = 0
     WHERE id = ? AND workspace_id = ? AND is_active = 1
       AND (role != 'pm' OR (
         SELECT COUNT(*) FROM members
         WHERE workspace_id = ? AND role = 'pm' AND is_active = 1
       ) > 1)`
  )
    .bind(id, currentMember.workspace_id, currentMember.workspace_id)
    .run();
  if (!result.meta.changes) {
    if (target.role === "pm") {
      return c.json({ error: "The workspace must keep at least one active PM." }, 409);
    }
    return c.json({ error: "Member is already inactive." }, 409);
  }

  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE member_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM password_resets WHERE member_id = ?").bind(id),
    c.env.DB.prepare("DELETE FROM push_subscriptions WHERE member_id = ?").bind(id),
  ]);
  return c.json({ removed: true, id });
});

api.get("/help-requests", async (c) => {
  const member = c.get("member");
  const requests = await c.env.DB.prepare(
    `SELECT h.id, h.workspace_id, h.requester_id, h.recipient_id, h.task_id, h.status,
            h.created_at, h.updated_at, requester.name AS requester_name,
            recipient.name AS recipient_name, t.title AS task_title
     FROM help_requests h
     INNER JOIN members requester ON requester.id = h.requester_id
     INNER JOIN members recipient ON recipient.id = h.recipient_id
     LEFT JOIN tasks t ON t.id = h.task_id
     WHERE h.workspace_id = ? AND (h.requester_id = ? OR h.recipient_id = ?)
     ORDER BY h.updated_at DESC, h.id DESC`
  )
    .bind(member.workspace_id, member.id, member.id)
    .all<HelpRequestRow>();
  if (requests.results.length === 0) return c.json({ requests: [] });

  const messages = await c.env.DB.prepare(
    `SELECT hm.id, hm.request_id, hm.sender_id, hm.body, hm.created_at, sender.name AS sender_name
     FROM help_request_messages hm
     INNER JOIN help_requests h ON h.id = hm.request_id
     INNER JOIN members sender ON sender.id = hm.sender_id
     WHERE h.workspace_id = ? AND (h.requester_id = ? OR h.recipient_id = ?)
     ORDER BY hm.id ASC`
  )
    .bind(member.workspace_id, member.id, member.id)
    .all<HelpRequestMessageRow>();

  const messagesByRequest = new Map<number, HelpRequestMessageRow[]>();
  for (const message of messages.results) {
    const list = messagesByRequest.get(message.request_id) ?? [];
    list.push(message);
    messagesByRequest.set(message.request_id, list);
  }
  return c.json({
    requests: requests.results.map((request) => ({
      ...request,
      messages: messagesByRequest.get(request.id) ?? [],
    })),
  });
});

api.post("/help-requests", async (c) => {
  const member = c.get("member");
  const parsed = createHelpRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid help request." }, 400);
  }
  if (parsed.data.recipient_id === member.id) {
    return c.json({ error: "Choose another teammate to ask for help." }, 400);
  }

  const recipient = await c.env.DB.prepare(
    "SELECT id FROM members WHERE id = ? AND workspace_id = ? AND is_active = 1"
  )
    .bind(parsed.data.recipient_id, member.workspace_id)
    .first<{ id: number }>();
  if (!recipient) return c.json({ error: "Teammate not found." }, 404);
  if (parsed.data.task_id !== null) {
    const task = await c.env.DB.prepare(
      `SELECT t.id FROM tasks t INNER JOIN projects p ON p.id = t.project_id
       WHERE t.id = ? AND p.workspace_id = ?`
    )
      .bind(parsed.data.task_id, member.workspace_id)
      .first<{ id: number }>();
    if (!task) return c.json({ error: "Task not found." }, 404);
  }

  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(
    "INSERT INTO help_requests (workspace_id, requester_id, recipient_id, task_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(member.workspace_id, member.id, parsed.data.recipient_id, parsed.data.task_id, now, now)
    .run();
  const requestId = Number(result.meta.last_row_id);
  try {
    await c.env.DB.prepare(
      "INSERT INTO help_request_messages (request_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)"
    )
      .bind(requestId, member.id, parsed.data.message, now)
      .run();
  } catch (error) {
    await c.env.DB.prepare("DELETE FROM help_requests WHERE id = ? AND workspace_id = ?")
      .bind(requestId, member.workspace_id)
      .run();
    throw error;
  }
  return c.json({ created: true, id: requestId }, 201);
});

api.post("/help-requests/:id/messages", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid help request id." }, 400);
  const member = c.get("member");
  const parsed = helpRequestMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Message must not be empty." }, 400);
  const request = await c.env.DB.prepare(
    `SELECT id FROM help_requests
     WHERE id = ? AND workspace_id = ? AND (requester_id = ? OR recipient_id = ?)`
  )
    .bind(id, member.workspace_id, member.id, member.id)
    .first<{ id: number }>();
  if (!request) return c.json({ error: "Help request not found." }, 404);

  const now = new Date().toISOString();
  const result = await c.env.DB.batch([
    c.env.DB.prepare(
      "INSERT INTO help_request_messages (request_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)"
    ).bind(id, member.id, parsed.data.message, now),
    c.env.DB.prepare(
      "UPDATE help_requests SET status = 'open', updated_at = ? WHERE id = ? AND workspace_id = ?"
    ).bind(now, id, member.workspace_id),
  ]);
  if (!result[0]?.meta.changes) return c.json({ error: "Could not add reply." }, 500);
  return c.json({ sent: true }, 201);
});

api.patch("/help-requests/:id", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid help request id." }, 400);
  const member = c.get("member");
  const parsed = z.object({ status: z.literal("resolved") }).safeParse(
    await c.req.json().catch(() => null)
  );
  if (!parsed.success) return c.json({ error: "Status must be resolved." }, 400);
  const result = await c.env.DB.prepare(
    `UPDATE help_requests SET status = 'resolved', updated_at = ?
     WHERE id = ? AND workspace_id = ? AND (requester_id = ? OR recipient_id = ?)`
  )
    .bind(new Date().toISOString(), id, member.workspace_id, member.id, member.id)
    .run();
  if (!result.meta.changes) return c.json({ error: "Help request not found." }, 404);
  return c.json({ resolved: true });
});

// GET /api/projects
api.get("/projects", async (c) => {
  const member = c.get("member");
  const projectsRes = await c.env.DB.prepare(
    "SELECT id, name, semester, deadline FROM projects WHERE workspace_id = ? ORDER BY COALESCE(deadline, '9999-12-31') ASC, id DESC"
  ).bind(member.workspace_id).all<Project>();

  const tasksRes = await c.env.DB.prepare(
    "SELECT t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url, t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment, t.due_date, t.updated_at FROM tasks t INNER JOIN projects p ON p.id = t.project_id WHERE p.workspace_id = ?"
  ).bind(member.workspace_id).all<TaskRow>();

  const fileCountsRes = await c.env.DB.prepare(
    "SELECT project_id, COUNT(*) as count FROM files WHERE workspace_id = ? AND project_id IS NOT NULL GROUP BY project_id"
  ).bind(member.workspace_id).all<{ project_id: number; count: number }>();

  const fileCountMap = new Map<number, number>();
  for (const row of fileCountsRes.results) {
    fileCountMap.set(row.project_id, Number(row.count));
  }

  const now = new Date();
  const tasksByProject = new Map<number, ReturnType<typeof enrichTask>[]>();
  for (const task of tasksRes.results) {
    const enriched = enrichTask(task, now);
    const list = tasksByProject.get(task.project_id) ?? [];
    list.push(enriched);
    tasksByProject.set(task.project_id, list);
  }

  const projects = projectsRes.results.map((project) => {
    const list = tasksByProject.get(project.id) ?? [];
    const total = list.length;
    const done = list.filter((t) => t.status === "done").length;
    const doing = list.filter((t) => t.status === "doing").length;
    const todo = list.filter((t) => t.status === "todo").length;
    const overdue = list.filter((t) => t.is_overdue).length;
    const stale = list.filter((t) => t.is_stale).length;
    const { percentage, label } = computeProgressLabel(done, total);

    return {
      ...project,
      total,
      done,
      doing,
      todo,
      overdue,
      stale,
      percentage,
      label,
      file_count: fileCountMap.get(project.id) ?? 0,
    };
  });

  return c.json({ projects });
});

// POST /api/projects (PM only)
api.post("/projects", requirePM, async (c) => {
  const member = c.get("member");
  const body = await c.req.json().catch(() => null);
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid project payload",
        issues: parsed.error.issues,
      },
      400
    );
  }

  const { name, semester = null, deadline = null } = parsed.data;
  const result = await c.env.DB.prepare(
    "INSERT INTO projects (name, semester, deadline, workspace_id) VALUES (?, ?, ?, ?)"
  )
    .bind(name, semester ?? null, deadline ?? null, member.workspace_id)
    .run();

  const created = await c.env.DB.prepare(
    "SELECT id, name, semester, deadline FROM projects WHERE id = ?"
  )
    .bind(result.meta.last_row_id)
    .first<Project>();

  return c.json({ project: created }, 201);
});

// DELETE /api/projects/:id (PM only)
api.delete("/projects/:id", requirePM, async (c) => {
  const member = c.get("member");
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return c.json({ error: "Invalid project id" }, 400);
  }

  const existing = await c.env.DB.prepare("SELECT id FROM projects WHERE id = ? AND workspace_id = ?")
    .bind(id, member.workspace_id)
    .first<{ id: number }>();
  if (!existing) {
    return c.json({ error: "Project not found" }, 404);
  }

  // Delete child tasks and unlink vault files so past files are preserved.
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE files SET project_id = NULL WHERE project_id = ? AND workspace_id = ?").bind(
      id, member.workspace_id
    ),
    c.env.DB.prepare("DELETE FROM tasks WHERE project_id = ? AND EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ?)").bind(
      id, id, member.workspace_id
    ),
    c.env.DB.prepare("DELETE FROM projects WHERE id = ? AND workspace_id = ?").bind(
      id, member.workspace_id
    ),
  ]);

  return c.json({ deleted: true, id });
});

// GET /api/tasks
api.get("/tasks", async (c) => {
  const member = c.get("member");
  const projectIdParam = c.req.query("project_id");
  const assigneeIdParam = c.req.query("assignee_id");
  const statusParam = c.req.query("status");
  const mineParam = c.req.query("mine");
  const overdueParam = c.req.query("overdue");

  const conditions: string[] = ["p.workspace_id = ?"];
  const params: Array<string | number> = [member.workspace_id];

  if (projectIdParam) {
    const projectId = parsePositiveIntId(projectIdParam);
    if (!projectId) return c.json({ error: "Invalid project_id" }, 400);
    conditions.push("t.project_id = ?");
    params.push(projectId);
  }

  if (mineParam === "true") {
    conditions.push(
      "EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.member_id = ?)"
    );
    params.push(member.id);
  } else if (assigneeIdParam) {
    const assigneeId = parsePositiveIntId(assigneeIdParam);
    if (!assigneeId) return c.json({ error: "Invalid assignee_id" }, 400);
    conditions.push(
      "EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = t.id AND ta.member_id = ?)"
    );
    params.push(assigneeId);
  }

  if (statusParam) {
    if (!["todo", "doing", "done"].includes(statusParam)) {
      return c.json({ error: "Invalid status filter" }, 400);
    }
    conditions.push("t.status = ?");
    params.push(statusParam);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const sql = `
    SELECT
      t.id,
      t.project_id,
      t.assignee_id,
      t.title,
      t.matkul,
      t.status,
      t.proof_url,
      t.review_status,
      t.review_requested_at,
      t.reviewed_by,
      t.reviewed_at,
      t.review_comment,
      t.due_date,
      t.updated_at,
      p.name AS project_name,
      p.semester AS project_semester,
      m.name AS assignee_name,
      m.email AS assignee_email
    FROM tasks t
    INNER JOIN projects p ON p.id = t.project_id
    INNER JOIN members m ON m.id = t.assignee_id
    ${whereClause}
    ORDER BY
      CASE t.status WHEN 'done' THEN 1 ELSE 0 END ASC,
      COALESCE(t.due_date, '9999-12-31') ASC,
      t.id DESC
  `;

  const res = await c.env.DB.prepare(sql)
    .bind(...params)
    .all<TaskRow>();

  const now = new Date();
  const assigneesByTask = await loadTaskAssignees(c.env.DB, member.workspace_id);
  let tasks = res.results.map((row) => enrichTaskWithAssignees(row, assigneesByTask, now));

  if (overdueParam === "true") {
    tasks = tasks.filter((t) => t.is_overdue);
  }

  return c.json({ tasks });
});

// POST /api/tasks (PM only)
api.post("/tasks", requirePM, async (c) => {
  const member = c.get("member");
  const body = await c.req.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid task payload",
        issues: parsed.error.issues,
      },
      400
    );
  }

  const {
    project_id,
    assignee_ids,
    title,
    matkul = null,
    due_date = null,
    proof_url = null,
  } = parsed.data;

  const project = await c.env.DB.prepare(
    "SELECT id FROM projects WHERE id = ? AND workspace_id = ?"
  )
    .bind(project_id, member.workspace_id)
    .first<{ id: number }>();
  if (!project) {
    return c.json({ error: "Project not found" }, 404);
  }

  const assigneePlaceholders = assignee_ids.map(() => "?").join(", ");
  const assignees = await c.env.DB.prepare(
    `SELECT id FROM members WHERE workspace_id = ? AND is_active = 1 AND id IN (${assigneePlaceholders})`
  )
    .bind(member.workspace_id, ...assignee_ids)
    .all<{ id: number }>();
  if (assignees.results.length !== assignee_ids.length) {
    return c.json({ error: "One or more assignees were not found in this workspace." }, 404);
  }

  const nowIso = new Date().toISOString();
  const result = await c.env.DB.prepare(
    "INSERT INTO tasks (project_id, assignee_id, title, matkul, status, proof_url, due_date, updated_at) VALUES (?, ?, ?, ?, 'todo', ?, ?, ?)"
  )
    .bind(project_id, assignee_ids[0], title, matkul ?? null, proof_url ?? null, due_date ?? null, nowIso)
    .run();
  const taskId = Number(result.meta.last_row_id);
  try {
    await c.env.DB.batch(
      assignee_ids.map((assigneeId) =>
        c.env.DB.prepare("INSERT OR IGNORE INTO task_assignees (task_id, member_id) VALUES (?, ?)")
          .bind(taskId, assigneeId)
      )
    );
  } catch (error) {
    await c.env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(taskId).run();
    throw error;
  }

  const created = await c.env.DB.prepare(
    `SELECT
      t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url,
      t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment, t.due_date, t.updated_at,
      p.name AS project_name, p.semester AS project_semester,
      m.name AS assignee_name, m.email AS assignee_email
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     INNER JOIN members m ON m.id = t.assignee_id
     WHERE t.id = ?`
  )
    .bind(taskId)
    .first<TaskRow>();

  const assigneesByTask = await loadTaskAssignees(c.env.DB, member.workspace_id);
  return c.json({ task: created ? enrichTaskWithAssignees(created, assigneesByTask) : null }, 201);
});

// PATCH /api/tasks/:id (Owner or PM; only PM reopens Done)
api.patch("/tasks/:id", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return c.json({ error: "Invalid task id" }, 400);
  }

  const member = c.get("member");
  const existing = await c.env.DB.prepare(
    `SELECT t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url,
            t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment,
            t.due_date, t.updated_at
     FROM tasks t INNER JOIN projects p ON p.id = t.project_id
     WHERE t.id = ? AND p.workspace_id = ?`
  )
    .bind(id, member.workspace_id)
    .first<TaskRow>();

  if (!existing) {
    return c.json({ error: "Task not found" }, 404);
  }

  const existingAssignees = await c.env.DB.prepare(
    "SELECT member_id FROM task_assignees WHERE task_id = ? ORDER BY member_id"
  )
    .bind(id)
    .all<{ member_id: number }>();
  const existingAssigneeIds = existingAssignees.results.map((row) => row.member_id);
  const isPM = member.role === "pm";
  const isOwner = existingAssigneeIds.includes(member.id);

  if (!isPM && !isOwner) {
    return c.json(
      { error: "Forbidden. You can only update your own tasks." },
      403
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid task update payload",
        issues: parsed.error.issues,
      },
      400
    );
  }

  const updates = parsed.data;

  // Members may only update status and proof_url on their own tasks.
  if (
    !isPM &&
    (updates.title !== undefined ||
      updates.matkul !== undefined ||
      updates.due_date !== undefined ||
      updates.assignee_id !== undefined ||
      updates.assignee_ids !== undefined)
  ) {
    return c.json(
      { error: "Forbidden. Only a PM can edit task details or assignees." },
      403
    );
  }

  if (!isPM && updates.status === "done") {
    return c.json({ error: "Submit the task for PM review before it can be marked Done." }, 409);
  }

  if (!isPM && existing.review_status === "pending" && updates.status !== undefined) {
    return c.json({ error: "This task is awaiting PM review." }, 409);
  }

  // Only PM can reopen a Done task.
  if (
    existing.status === "done" &&
    updates.status !== undefined &&
    updates.status !== "done" &&
    !isPM
  ) {
    return c.json(
      { error: "Forbidden. Only a PM can reopen a Done task." },
      403
    );
  }

  const nextStatus = updates.status ?? existing.status;
  const nextProof =
    updates.proof_url !== undefined ? updates.proof_url : existing.proof_url;
  const nextTitle = updates.title ?? existing.title;
  const nextMatkul = updates.matkul !== undefined ? updates.matkul : existing.matkul;
  const nextDueDate =
    updates.due_date !== undefined ? updates.due_date : existing.due_date;
  const nextAssigneeIds = updates.assignee_ids
    ?? (updates.assignee_id !== undefined ? [updates.assignee_id] : existingAssigneeIds);
  if (
    updates.assignee_ids !== undefined ||
    updates.assignee_id !== undefined
  ) {
    const placeholders = nextAssigneeIds.map(() => "?").join(", ");
    const targetMembers = await c.env.DB.prepare(
      `SELECT id FROM members WHERE workspace_id = ? AND is_active = 1 AND id IN (${placeholders})`
    )
      .bind(member.workspace_id, ...nextAssigneeIds)
      .all<{ id: number }>();
    if (targetMembers.results.length !== nextAssigneeIds.length) {
      return c.json({ error: "One or more assignees were not found in this workspace." }, 404);
    }
  }
  const nextAssigneeId = nextAssigneeIds[0];
  const updatedAt = new Date().toISOString();
  let nextReviewStatus = existing.review_status;
  let nextReviewRequestedAt = existing.review_requested_at;
  let nextReviewedBy = existing.reviewed_by;
  let nextReviewedAt = existing.reviewed_at;
  if (isPM && updates.status !== undefined && updates.status !== existing.status) {
    if (updates.status === "done") {
      nextReviewStatus = "approved";
      nextReviewedBy = member.id;
      nextReviewedAt = updatedAt;
    } else {
      nextReviewStatus = null;
      nextReviewRequestedAt = null;
      nextReviewedBy = null;
      nextReviewedAt = null;
    }
  }

  const updatesBatch = [
    c.env.DB.prepare(
    `UPDATE tasks
     SET status = ?, proof_url = ?, title = ?, matkul = ?, due_date = ?, assignee_id = ?,
         review_status = ?, review_requested_at = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ?`
    ).bind(
      nextStatus,
      nextProof ?? null,
      nextTitle,
      nextMatkul ?? null,
      nextDueDate ?? null,
      nextAssigneeId,
      nextReviewStatus,
      nextReviewRequestedAt,
      nextReviewedBy,
      nextReviewedAt,
      updatedAt,
      id
    ),
  ];
  const shouldSyncVaultEntry =
    Boolean(nextProof) &&
    (
      existing.review_status === "pending" ||
      existing.review_status === "approved" ||
      (isPM && nextStatus === "done")
    ) &&
    (
      updates.proof_url !== undefined ||
      updates.title !== undefined ||
      updates.matkul !== undefined ||
      (isPM && nextStatus === "done")
    );
  if (shouldSyncVaultEntry) {
    updatesBatch.push(taskProofVaultUpsert(c.env.DB, id, member.workspace_id, member.id));
  }
  if (updates.assignee_ids !== undefined || updates.assignee_id !== undefined) {
    updatesBatch.push(
      c.env.DB.prepare("DELETE FROM task_assignees WHERE task_id = ?").bind(id),
      ...nextAssigneeIds.map((assigneeId) =>
        c.env.DB.prepare("INSERT OR IGNORE INTO task_assignees (task_id, member_id) VALUES (?, ?)")
          .bind(id, assigneeId)
      )
    );
  }
  await c.env.DB.batch(updatesBatch);

  const updated = await c.env.DB.prepare(
    `SELECT
      t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url,
      t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment, t.due_date, t.updated_at,
      p.name AS project_name, p.semester AS project_semester,
      m.name AS assignee_name, m.email AS assignee_email
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     INNER JOIN members m ON m.id = t.assignee_id
     WHERE t.id = ?`
  )
    .bind(id)
    .first<TaskRow>();

  const assigneesByTask = await loadTaskAssignees(c.env.DB, member.workspace_id);
  return c.json({ task: updated ? enrichTaskWithAssignees(updated, assigneesByTask) : null });
});

api.post("/tasks/:id/review", async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid task id" }, 400);

  const member = c.get("member");
  const task = await c.env.DB.prepare(
    `SELECT t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url,
            t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment,
            t.due_date, t.updated_at
     FROM tasks t
     INNER JOIN projects p ON p.id = t.project_id
     WHERE t.id = ? AND p.workspace_id = ?`
  )
    .bind(id, member.workspace_id)
    .first<TaskRow>();
  if (!task) return c.json({ error: "Task not found" }, 404);

  const parsed = taskReviewSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid review action." }, 400);
  }

  const isPM = member.role === "pm";
  if (parsed.data.action === "submit") {
    const assignee = await c.env.DB.prepare(
      "SELECT 1 AS assigned FROM task_assignees WHERE task_id = ? AND member_id = ?"
    )
      .bind(id, member.id)
      .first<{ assigned: number }>();
    if (!assignee) {
      return c.json({ error: "Only an assignee can submit this task for review." }, 403);
    }
    if (task.status === "done" || task.review_status === "pending") {
      return c.json({ error: "This task cannot be submitted for review right now." }, 409);
    }

    const submittedAt = new Date().toISOString();
    const proofUrl = parsed.data.proof_url !== undefined
      ? parsed.data.proof_url
      : task.proof_url;
    const statements = [
      c.env.DB.prepare(
        `UPDATE tasks
         SET status = CASE WHEN status = 'todo' THEN 'doing' ELSE status END,
             proof_url = ?, review_status = 'pending', review_requested_at = ?,
             reviewed_by = NULL, reviewed_at = NULL, review_comment = NULL, updated_at = ?
         WHERE id = ? AND project_id IN (
           SELECT id FROM projects WHERE workspace_id = ?
         ) AND COALESCE(review_status, '') != 'pending' AND status != 'done'`
      ).bind(proofUrl ?? null, submittedAt, submittedAt, id, member.workspace_id),
    ];
    if (proofUrl) {
      statements.push(
        taskProofVaultUpsert(c.env.DB, id, member.workspace_id, member.id, submittedAt)
      );
    }
    const results = await c.env.DB.batch(statements);
    if (!results[0]?.meta.changes) {
      return c.json({ error: "This task was already submitted or has been completed." }, 409);
    }
    return c.json({ submitted: true, review_status: "pending" });
  }

  if (!isPM) {
    return c.json({ error: "Only a PM can review task completion." }, 403);
  }
  if (task.review_status !== "pending") {
    return c.json({ error: "This task is not awaiting review." }, 409);
  }

  const reviewedAt = new Date().toISOString();
  const approved = parsed.data.action === "approve";
  const reviewComment = parsed.data.action === "request_changes" ? parsed.data.comment : null;
  const result = await c.env.DB.prepare(
    `UPDATE tasks
     SET status = ?, review_status = ?, reviewed_by = ?, reviewed_at = ?, review_comment = ?, updated_at = ?
     WHERE id = ? AND review_status = 'pending'
       AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?)`
  )
    .bind(
      approved ? "done" : "doing",
      approved ? "approved" : "rejected",
      member.id,
      reviewedAt,
      reviewComment,
      reviewedAt,
      id,
      member.workspace_id
    )
    .run();
  if (!result.meta.changes) {
    return c.json({ error: "This task is no longer awaiting review." }, 409);
  }
  const notification = sendReviewNotice(
    c.env,
    task.id,
    task.title,
    member.id,
    approved,
    reviewComment
  ).catch((error: unknown) => {
    console.error(
      "Task review notification failed",
      task.id,
      error instanceof Error ? error.message : "Unexpected push error"
    );
  });
  await retainNotificationExecution(c, notification);
  return c.json({ reviewed: true, decision: parsed.data.action });
});

// DELETE /api/tasks/:id (PM only)
api.delete("/tasks/:id", requirePM, async (c) => {
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return c.json({ error: "Invalid task id" }, 400);
  }

  const member = c.get("member");
  const result = await c.env.DB.prepare(
    "DELETE FROM tasks WHERE id = ? AND EXISTS (SELECT 1 FROM projects WHERE projects.id = tasks.project_id AND projects.workspace_id = ?)"
  )
    .bind(id, member.workspace_id)
    .run();

  if (!result.meta.changes) {
    return c.json({ error: "Task not found" }, 404);
  }

  return c.json({ deleted: true, id });
});

// GET /api/progress
api.get("/progress", async (c) => {
  const member = c.get("member");
  const [membersRes, projectsRes, tasksRes] = await Promise.all([
    c.env.DB.prepare(
      "SELECT id, name, email, username, role, workspace_id FROM members WHERE workspace_id = ? AND is_active = 1 ORDER BY CASE WHEN role = 'pm' THEN 0 ELSE 1 END, name ASC"
    ).bind(member.workspace_id).all<Member>(),
    c.env.DB.prepare(
      "SELECT id, name, semester, deadline FROM projects WHERE workspace_id = ? ORDER BY COALESCE(deadline, '9999-12-31') ASC, id DESC"
    ).bind(member.workspace_id).all<Project>(),
    c.env.DB.prepare(
      `SELECT
        t.id, t.project_id, t.assignee_id, t.title, t.matkul, t.status, t.proof_url,
        t.review_status, t.review_requested_at, t.reviewed_by, t.reviewed_at, t.review_comment, t.due_date, t.updated_at,
        p.name AS project_name, p.semester AS project_semester,
        m.name AS assignee_name, m.email AS assignee_email
       FROM tasks t
       INNER JOIN projects p ON p.id = t.project_id
       INNER JOIN members m ON m.id = t.assignee_id
       WHERE p.workspace_id = ?
       ORDER BY
         CASE t.status WHEN 'done' THEN 1 ELSE 0 END ASC,
         COALESCE(t.due_date, '9999-12-31') ASC,
         t.id DESC`
    ).bind(member.workspace_id).all<TaskRow>(),
  ]);

  const now = new Date();
  const assigneesByTask = await loadTaskAssignees(c.env.DB, member.workspace_id);
  const enrichedTasks = tasksRes.results.map((row) =>
    enrichTaskWithAssignees(row, assigneesByTask, now)
  );

  const members: MemberProgress[] = membersRes.results.map((m) => {
    const owned = enrichedTasks.filter((t) => t.assignee_ids?.includes(m.id));
    const total = owned.length;
    const done = owned.filter((t) => t.status === "done").length;
    const doing = owned.filter((t) => t.status === "doing").length;
    const todo = owned.filter((t) => t.status === "todo").length;
    const overdue = owned.filter((t) => t.is_overdue).length;
    const stale = owned.filter((t) => t.is_stale).length;
    const open_tasks = owned.filter((t) => t.status !== "done");
    const { percentage, label } = computeProgressLabel(done, total);

    return {
      id: m.id,
      name: m.name,
      email: m.email,
      username: m.username ?? null,
      role: m.role,
      total,
      done,
      doing,
      todo,
      overdue,
      stale,
      percentage,
      label,
      open_tasks,
    };
  });

  const projects: ProjectProgress[] = projectsRes.results.map((p) => {
    const list = enrichedTasks.filter((t) => t.project_id === p.id);
    const total = list.length;
    const done = list.filter((t) => t.status === "done").length;
    const doing = list.filter((t) => t.status === "doing").length;
    const todo = list.filter((t) => t.status === "todo").length;
    const overdue = list.filter((t) => t.is_overdue).length;
    const stale = list.filter((t) => t.is_stale).length;
    const { percentage, label } = computeProgressLabel(done, total);

    return {
      id: p.id,
      name: p.name,
      semester: p.semester,
      deadline: p.deadline,
      total,
      done,
      doing,
      todo,
      overdue,
      stale,
      percentage,
      label,
    };
  });

  const totalTasks = enrichedTasks.length;
  const doneTasks = enrichedTasks.filter((t) => t.status === "done").length;
  const overdueTasks = enrichedTasks.filter((t) => t.is_overdue).length;
  const staleTasks = enrichedTasks.filter((t) => t.is_stale).length;
  const lateMembers = members.filter((m) => m.overdue > 0).length;
  const overall = computeProgressLabel(doneTasks, totalTasks);

  return c.json({
    summary: {
      total_tasks: totalTasks,
      done_tasks: doneTasks,
      open_tasks: totalTasks - doneTasks,
      overdue_tasks: overdueTasks,
      stale_tasks: staleTasks,
      late_members: lateMembers,
      total_projects: projects.length,
      total_members: members.length,
      percentage: overall.percentage,
      label: overall.label,
    },
    members,
    projects,
  });
});

// GET /api/files (search by q, filter by project_id and type)
function normalizeFileSearchValue(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function scoreFileSearch(file: FileRow, query: string): number {
  const queryValue = normalizeFileSearchValue(query);
  if (!queryValue) return 0;
  const fields = [
    file.title,
    file.matkul,
    file.type,
    file.project_name,
    file.project_semester,
    file.uploaded_by_name,
    file.drive_url,
    file.repo_url,
  ];
  const values = fields.map((field) => normalizeFileSearchValue(field));
  if (values.some((value) => value === queryValue)) return 100;
  if (values.some((value) => value.startsWith(queryValue))) return 80;
  if (values.some((value) => value.includes(queryValue))) return 60;

  const queryTokens = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const words = fields.flatMap((field) =>
    (field ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  );
  if (queryTokens.length && queryTokens.every((token) => words.some((word) => word.startsWith(token)))) {
    return 40;
  }
  return 0;
}

api.get("/files", async (c) => {
  const member = c.get("member");
  const q = c.req.query("q")?.trim() ?? "";
  const projectIdParam = c.req.query("project_id");
  const typeParam = c.req.query("type")?.trim() ?? "";

  const conditions: string[] = ["f.workspace_id = ?"];
  const params: Array<string | number> = [member.workspace_id];

  if (projectIdParam) {
    if (projectIdParam === "unassigned") {
      conditions.push("f.project_id IS NULL");
    } else {
      const projectId = parsePositiveIntId(projectIdParam);
      if (!projectId) return c.json({ error: "Invalid project_id" }, 400);
      conditions.push("f.project_id = ?");
      params.push(projectId);
    }
  }

  if (typeParam) {
    conditions.push("LOWER(COALESCE(f.type, '')) = LOWER(?)");
    params.push(typeParam);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const sql = `
    SELECT
      f.id,
      f.project_id,
      f.uploaded_by,
      f.title,
      f.matkul,
      f.type,
      f.drive_url,
      f.repo_url,
      p.name AS project_name,
      p.semester AS project_semester,
      m.name AS uploaded_by_name
    FROM files f
    LEFT JOIN projects p ON p.id = f.project_id
    LEFT JOIN members m ON m.id = f.uploaded_by
    ${whereClause}
    ORDER BY f.id DESC
  `;

  const res = await c.env.DB.prepare(sql)
    .bind(...params)
    .all<FileRow>();

  if (!q) return c.json({ files: res.results });
  const files = res.results
    .map((file) => ({ file, score: scoreFileSearch(file, q) }))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || b.file.id - a.file.id)
    .map((result) => result.file);
  return c.json({ files });
});

// POST /api/files (Any team member)
api.post("/files", async (c) => {
  const member = c.get("member");
  const body = await c.req.json().catch(() => null);
  const parsed = createFileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid vault link payload",
        issues: parsed.error.issues,
      },
      400
    );
  }

  const {
    project_id = null,
    title,
    matkul = null,
    type = null,
    drive_url = null,
    repo_url = null,
  } = parsed.data;

  if (project_id !== null) {
    const project = await c.env.DB.prepare(
      "SELECT id FROM projects WHERE id = ? AND workspace_id = ?"
    )
      .bind(project_id, member.workspace_id)
      .first<{ id: number }>();
    if (!project) {
      return c.json({ error: "Project not found" }, 404);
    }
  }

  const result = await c.env.DB.prepare(
    "INSERT INTO files (project_id, uploaded_by, title, matkul, type, drive_url, repo_url, workspace_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(
      project_id ?? null,
      member.id,
      title,
      matkul ?? null,
      type ?? null,
      drive_url ?? null,
      repo_url ?? null,
      member.workspace_id
    )
    .run();

  const created = await c.env.DB.prepare(
    `SELECT
      f.id, f.project_id, f.uploaded_by, f.title, f.matkul, f.type, f.drive_url, f.repo_url,
      p.name AS project_name, p.semester AS project_semester,
      m.name AS uploaded_by_name
     FROM files f
     LEFT JOIN projects p ON p.id = f.project_id
     LEFT JOIN members m ON m.id = f.uploaded_by
     WHERE f.id = ?`
  )
    .bind(result.meta.last_row_id)
    .first<FileRow>();

  return c.json({ file: created }, 201);
});

// PATCH /api/files/:id (PM only)
api.patch("/files/:id", requirePM, async (c) => {
  const member = c.get("member");
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return c.json({ error: "Invalid file id" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateFileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid vault entry update",
        issues: parsed.error.issues,
      },
      400
    );
  }

  const existing = await c.env.DB.prepare(
    "SELECT id, project_id, title, matkul, type, drive_url, repo_url FROM files WHERE id = ? AND workspace_id = ?"
  )
    .bind(id, member.workspace_id)
    .first<FileRow>();
  if (!existing) {
    return c.json({ error: "Vault entry not found" }, 404);
  }

  const updates = parsed.data;
  const projectId =
    updates.project_id !== undefined ? updates.project_id : existing.project_id;
  const title = updates.title !== undefined ? updates.title : existing.title;
  const matkul = updates.matkul !== undefined ? updates.matkul : existing.matkul;
  const type = updates.type !== undefined ? updates.type : existing.type;
  const driveUrl =
    updates.drive_url !== undefined ? updates.drive_url : existing.drive_url;
  const repoUrl =
    updates.repo_url !== undefined ? updates.repo_url : existing.repo_url;

  if (!driveUrl && !repoUrl) {
    return c.json(
      { error: "Simpan minimal satu tautan dokumen atau Git." },
      400
    );
  }

  if (projectId !== null) {
    const project = await c.env.DB.prepare(
      "SELECT id FROM projects WHERE id = ? AND workspace_id = ?"
    )
      .bind(projectId, member.workspace_id)
      .first<{ id: number }>();
    if (!project) {
      return c.json({ error: "Project not found" }, 404);
    }
  }

  await c.env.DB.prepare(
    "UPDATE files SET project_id = ?, title = ?, matkul = ?, type = ?, drive_url = ?, repo_url = ? WHERE id = ? AND workspace_id = ?"
  )
    .bind(
      projectId,
      title,
      matkul,
      type,
      driveUrl,
      repoUrl,
      id,
      member.workspace_id
    )
    .run();

  const updated = await c.env.DB.prepare(
    `SELECT
      f.id, f.project_id, f.uploaded_by, f.title, f.matkul, f.type, f.drive_url, f.repo_url,
      p.name AS project_name, p.semester AS project_semester,
      m.name AS uploaded_by_name
     FROM files f
     LEFT JOIN projects p ON p.id = f.project_id
     LEFT JOIN members m ON m.id = f.uploaded_by
     WHERE f.id = ? AND f.workspace_id = ?`
  )
    .bind(id, member.workspace_id)
    .first<FileRow>();

  return c.json({ file: updated });
});

// DELETE /api/files/:id (PM only)
api.delete("/files/:id", requirePM, async (c) => {
  const member = c.get("member");
  const id = parsePositiveIntId(c.req.param("id"));
  if (!id) {
    return c.json({ error: "Invalid file id" }, 400);
  }

  const result = await c.env.DB.prepare(
    "DELETE FROM files WHERE id = ? AND workspace_id = ?"
  )
    .bind(id, member.workspace_id)
    .run();

  if (!result.meta.changes) {
    return c.json({ error: "File not found" }, 404);
  }

  return c.json({ deleted: true, id });
});

app.route("/api", publicApi);
app.route("/api", api);

app.all("/api/*", (c) => c.json({ error: "API route not found" }, 404));

// Fallback to Cloudflare Workers Static Assets when running deployed.
app.get("*", async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default {
  fetch: app.fetch,
  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    const now = new Date(controller.scheduledTime);
    ctx.waitUntil(sendClassAttendanceReminders(env, now));
    if (now.getUTCMinutes() % 15 === 0) {
      ctx.waitUntil(sendDeadlineReminders(env, now));
    }
  },
};
