import { describe, expect, it } from "vitest";
import {
  expandClassSchedules,
  firstClassDate,
  isClassScheduledOn,
  jakartaDateTime,
} from "../src/lib/class-schedules";
import type { ClassSchedule } from "../src/lib/types";

const weeklyLimit: ClassSchedule = {
  id: 1,
  matkul: "Basis Data",
  weekday: 1,
  start_time: "09:00",
  start_date: "2026-03-04",
  end_date: null,
  occurrence_limit: 2,
  updated_at: "2026-03-01T00:00:00.000Z",
};

describe("weekly class schedules", () => {
  it("finds the first matching weekday and stops at the meeting limit", () => {
    expect(firstClassDate(weeklyLimit)).toBe("2026-03-09");
    expect(isClassScheduledOn(weeklyLimit, "2026-03-09")).toBe(true);
    expect(isClassScheduledOn(weeklyLimit, "2026-03-16")).toBe(true);
    expect(isClassScheduledOn(weeklyLimit, "2026-03-23")).toBe(false);
  });

  it("includes the end date and returns occurrences in calendar order", () => {
    const schedule = { ...weeklyLimit, end_date: "2026-03-16", occurrence_limit: null };
    expect(isClassScheduledOn(schedule, "2026-03-16")).toBe(true);
    expect(
      expandClassSchedules([schedule], "2026-03-08", "2026-03-23")
        .map((occurrence) => occurrence.occurrence_date)
    ).toEqual(["2026-03-09", "2026-03-16"]);
  });

  it("uses Jakarta date and weekday across the UTC date boundary", () => {
    expect(jakartaDateTime(new Date("2026-03-04T17:30:00.000Z"))).toEqual({
      date: "2026-03-05",
      time: "00:30",
      weekday: 4,
    });
  });
});
