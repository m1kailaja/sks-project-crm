import { z } from "zod";

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isSupportedPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return url.protocol === "https:"
      && !url.username
      && !url.password
      && (
        hostname === "fcm.googleapis.com"
        || hostname === "web.push.apple.com"
        || hostname.endsWith(".push.services.mozilla.com")
        || hostname.endsWith(".notify.windows.com")
      );
  } catch {
    return false;
  }
}

export const pushEndpointSchema = z
  .string()
  .url()
  .max(2048)
  .refine(isSupportedPushEndpoint, { message: "Unsupported push service endpoint." });

const optionalUrlSchema = z
  .string()
  .trim()
  .max(2000, "URL is too long")
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .refine((v) => !v || isSafeHttpUrl(v), {
    message: "URL must start with http:// or https://",
  });

const optionalDateSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), {
    message: "Date must use YYYY-MM-DD format",
  });

const optionalTaskDeadlineSchema = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional()
  .refine((value) => {
    if (!value) return true;
    const match = /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):[0-5]\d)?$/.exec(value);
    if (!match) return false;
    const parsedDate = Date.parse(`${match[1]}T00:00:00.000Z`);
    return Number.isFinite(parsedDate) && new Date(parsedDate).toISOString().slice(0, 10) === match[1];
  }, {
    message: "Deadline must use YYYY-MM-DDTHH:mm format",
  })
  .transform((value) =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59` : value
  );

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(160),
  semester: z
    .string()
    .trim()
    .max(80)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  deadline: optionalDateSchema,
  courses: z
    .array(z.string().trim().min(1, "Course name is required").max(120))
    .max(80, "A project can have at most 80 courses")
    .optional()
    .default([])
    .transform((courses) => {
      const unique = new Map<string, string>();
      for (const course of courses) {
        const key = course.toLowerCase();
        if (!unique.has(key)) unique.set(key, course);
      }
      return [...unique.values()];
    }),
});

export const createTaskSchema = z.object({
  project_id: z.coerce.number().int().positive("Project is required"),
  assignee_ids: z.array(z.coerce.number().int().positive()).min(1).max(50).optional(),
  assignee_id: z.coerce.number().int().positive().optional(),
  title: z.string().trim().min(1, "Task title is required").max(220),
  matkul: z.string().trim().max(120).transform((v) => v === "" ? null : v).nullable().optional(),
  description: z.string().trim().max(280).transform((v) => v === "" ? null : v).nullable().optional(),
  due_date: optionalTaskDeadlineSchema,
  proof_url: optionalUrlSchema,
}).transform((data) => ({
  ...data,
  assignee_ids: [...new Set(data.assignee_ids ?? (data.assignee_id ? [data.assignee_id] : []))],
})).refine((data) => data.assignee_ids.length > 0, {
  message: "At least one assignee is required",
});

export const updateTaskSchema = z
  .object({
    status: z.enum(["todo", "doing", "done"]).optional(),
    proof_url: optionalUrlSchema,
    title: z.string().trim().min(1).max(220).optional(),
    matkul: z.string().trim().max(120).transform((v) => v === "" ? null : v).nullable().optional(),
    description: z.string().trim().max(280).transform((v) => v === "" ? null : v).nullable().optional(),
    due_date: optionalTaskDeadlineSchema,
    assignee_id: z.coerce.number().int().positive().optional(),
    assignee_ids: z.array(z.coerce.number().int().positive()).min(1).max(50).optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.proof_url !== undefined ||
      data.title !== undefined ||
      data.matkul !== undefined ||
      data.description !== undefined ||
      data.due_date !== undefined ||
      data.assignee_id !== undefined ||
      data.assignee_ids !== undefined,
    { message: "Provide at least one field to update" }
  );

export const taskReviewSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("submit"),
    proof_url: optionalUrlSchema,
  }),
  z.object({
    action: z.literal("approve"),
  }),
  z.object({
    action: z.literal("request_changes"),
    comment: z.string().trim().min(1, "A comment is required when requesting changes.").max(1000),
  }),
]);

export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: z.string().min(32).max(200),
    auth: z.string().min(16).max(100),
  }),
});

export const languagePreferenceSchema = z.object({
  language: z.enum(["en", "id"]),
});

const classScheduleDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, { message: "Date must be a valid YYYY-MM-DD date." });

function firstWeekdayOnOrAfter(date: string, weekday: number): string {
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  const day = new Date(timestamp).getUTCDay();
  const offset = (weekday - day + 7) % 7;
  return new Date(timestamp + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const classScheduleSchema = z.object({
  matkul: z.string().trim().min(1, "Mata kuliah wajib diisi.").max(120),
  weekday: z.coerce.number().int().min(0).max(6),
  start_time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Pilih jam mulai yang valid."),
  start_date: classScheduleDateSchema,
  end_date: classScheduleDateSchema.nullable().optional().transform((value) => value ?? null),
  occurrence_limit: z.coerce.number().int().min(1).max(520).nullable().optional()
    .transform((value) => value ?? null),
}).superRefine((value, context) => {
  const hasEndDate = value.end_date !== null;
  const hasOccurrenceLimit = value.occurrence_limit !== null;
  if (hasEndDate === hasOccurrenceLimit) {
    context.addIssue({
      code: "custom",
      message: "Choose an end date or a meeting limit.",
      path: ["end_date"],
    });
  }
  if (value.end_date && value.end_date < firstWeekdayOnOrAfter(value.start_date, value.weekday)) {
    context.addIssue({
      code: "custom",
      message: "The end date must include at least one class meeting.",
      path: ["end_date"],
    });
  }
});

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(32, "Username must be 32 characters or fewer")
  .regex(/^[a-zA-Z0-9._-]+$/, "Use only letters, numbers, dots, underscores, and hyphens")
  .transform((username) => username.toLowerCase());

export const updateMemberProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  username: usernameSchema,
});

export const createHelpRequestSchema = z.object({
  recipient_id: z.coerce.number().int().positive(),
  task_id: z.union([z.coerce.number().int().positive(), z.literal(""), z.null()]).optional()
    .transform((value) => value === "" || value === undefined ? null : value),
  message: z.string().trim().min(1).max(4000),
});

export const helpRequestMessageSchema = z.object({
  message: z.string().trim().min(1).max(4000),
});

const fileFieldsSchema = z.object({
    project_id: z
      .union([z.coerce.number().int().positive(), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v === "" || v === undefined ? null : v)),
    title: z.string().trim().min(1, "Title is required").max(200),
    type: z
      .string()
      .trim()
      .max(60)
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    matkul: z
      .string()
      .trim()
      .max(120, "Mata kuliah maksimal 120 karakter")
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional(),
    drive_url: optionalUrlSchema,
    repo_url: optionalUrlSchema,
  });

export const createFileSchema = fileFieldsSchema.extend({
  workspace_id: z.number().int().positive().optional(),
}).refine(
  (data) => Boolean(data.drive_url || data.repo_url),
  {
    message: "Provide at least a Drive link or a Git repository link",
  }
);

export const updateFileSchema = fileFieldsSchema.partial().refine(
  (data) => Object.values(data).some((value) => value !== undefined),
  { message: "Provide at least one field to update" }
);

export function parsePositiveIntId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
