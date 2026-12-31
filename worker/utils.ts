import type { TaskDTO, TaskRow } from "./types.ts";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getTodayDateUTC(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function diffDaysUTC(fromYmd: string, toYmd: string): number {
  const from = Date.parse(`${fromYmd}T00:00:00Z`);
  const to = Date.parse(`${toYmd}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.floor((to - from) / MS_PER_DAY);
}

export function parseTimestampMs(raw: string | null | undefined): number {
  if (!raw) return Number.NaN;
  // SQLite CURRENT_TIMESTAMP produces "YYYY-MM-DD HH:MM:SS" in UTC without Z.
  const normalized = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  return Date.parse(normalized);
}

export function enrichTask(row: TaskRow, now: Date = new Date()): TaskDTO {
  const today = getTodayDateUTC(now);
  const due = row.due_date ? row.due_date.slice(0, 10) : null;
  const isNotDone = row.status !== "done";

  const daysOverdue =
    isNotDone && due && due < today ? Math.max(1, diffDaysUTC(due, today)) : 0;
  const isOverdue = daysOverdue > 0;

  const updatedMs = parseTimestampMs(row.updated_at);
  const daysSinceUpdate = Number.isNaN(updatedMs)
    ? 0
    : Math.max(0, Math.floor((now.getTime() - updatedMs) / MS_PER_DAY));
  const isStale = isNotDone && daysSinceUpdate >= 3;

  return {
    ...row,
    is_overdue: isOverdue,
    days_overdue: daysOverdue,
    is_stale: isStale,
    days_since_update: daysSinceUpdate,
  };
}

export function computeProgressLabel(done: number, total: number): {
  percentage: number | null;
  label: string;
} {
  if (total === 0) {
    return { percentage: null, label: "No tasks yet" };
  }
  const percentage = Math.round((done / total) * 100);
  return { percentage, label: `${done} / ${total} (${percentage}%)` };
}
