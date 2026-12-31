import type { ClassSchedule } from "./types";

export interface ClassOccurrence extends ClassSchedule {
  occurrence_date: string;
}

export function jakartaDateTime(now = new Date()): {
  date: string;
  time: string;
  weekday: number;
} {
  const parts = new Map(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value])
  );
  const date = `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`;
  return {
    date,
    time: `${parts.get("hour")}:${parts.get("minute")}`,
    weekday: new Date(`${date}T00:00:00.000Z`).getUTCDay(),
  };
}

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`) / 86_400_000;
}

function formatDayNumber(value: number): string {
  return new Date(value * 86_400_000).toISOString().slice(0, 10);
}

export function firstClassDate(schedule: Pick<ClassSchedule, "weekday" | "start_date">): string {
  const startDay = dayNumber(schedule.start_date);
  const startWeekday = new Date(startDay * 86_400_000).getUTCDay();
  return formatDayNumber(startDay + (schedule.weekday - startWeekday + 7) % 7);
}

export function isClassScheduledOn(
  schedule: ClassSchedule,
  date: string
): boolean {
  const firstDate = firstClassDate(schedule);
  if (date < firstDate || (schedule.end_date && date > schedule.end_date)) return false;
  const firstDay = dayNumber(firstDate);
  const targetDay = dayNumber(date);
  const daysAfterStart = targetDay - firstDay;
  if (daysAfterStart < 0 || daysAfterStart % 7 !== 0) return false;
  const meetingNumber = daysAfterStart / 7 + 1;
  return schedule.occurrence_limit === null || meetingNumber <= schedule.occurrence_limit;
}

export function expandClassSchedules(
  schedules: ClassSchedule[],
  fromDate: string,
  toDate: string
): ClassOccurrence[] {
  const firstDay = dayNumber(fromDate);
  const lastDay = dayNumber(toDate);
  const occurrences: ClassOccurrence[] = [];

  for (let day = firstDay; day <= lastDay; day += 1) {
    const date = formatDayNumber(day);
    for (const schedule of schedules) {
      if (isClassScheduledOn(schedule, date)) {
        occurrences.push({ ...schedule, occurrence_date: date });
      }
    }
  }
  return occurrences.sort((a, b) =>
    a.occurrence_date.localeCompare(b.occurrence_date)
    || a.start_time.localeCompare(b.start_time)
    || a.matkul.localeCompare(b.matkul)
  );
}
