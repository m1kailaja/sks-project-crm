import { describe, expect, it } from "vitest";
import { createTaskSchema, updateTaskSchema } from "../worker/validation.ts";
import { enrichTask } from "../worker/utils.ts";
import type { TaskRow } from "../worker/types.ts";
import { formatDeadline } from "../src/lib/utils.ts";

const taskPayload = {
  project_id: 1,
  assignee_ids: [1],
  title: "Finish report",
};

function taskRow(due_date: string | null, status: TaskRow["status"] = "todo"): TaskRow {
  return {
    id: 1,
    project_id: 1,
    assignee_id: 1,
    title: "Finish report",
    matkul: null,
    description: null,
    status,
    proof_url: null,
    review_status: null,
    review_requested_at: null,
    reviewed_by: null,
    reviewed_at: null,
    review_comment: null,
    due_date,
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("task deadline date and time", () => {
  it("defaults date-only API deadlines to 23:59 WIB", () => {
    const parsed = createTaskSchema.parse({
      ...taskPayload,
      due_date: "2026-06-02",
    });
    expect(parsed.due_date).toBe("2026-06-02T23:59");
  });

  it("accepts valid deadline times and rejects invalid dates or times", () => {
    expect(updateTaskSchema.safeParse({ due_date: "2026-06-02T09:30" }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ due_date: "2026-02-30T09:30" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ due_date: "2026-06-02T24:00" }).success).toBe(false);
  });

  it("formats task deadlines with their WIB time", () => {
    expect(formatDeadline("2026-06-02T23:59", "en-US")).toBe("Jun 2, 2026 · 23:59 WIB");
  });

  it("becomes overdue after the deadline time in WIB, not at the start of the date", () => {
    const deadline = taskRow("2026-06-02T23:59");
    const justBefore = enrichTask(deadline, new Date("2026-06-02T16:58:59.000Z"));
    const justAfter = enrichTask(deadline, new Date("2026-06-02T16:59:01.000Z"));

    expect(justBefore.is_overdue).toBe(false);
    expect(justAfter.is_overdue).toBe(true);
    expect(justAfter.days_overdue).toBe(1);
  });

  it("keeps completed tasks from becoming overdue", () => {
    const completed = enrichTask(
      taskRow("2026-06-02T23:59", "done"),
      new Date("2026-06-02T17:00:00.000Z")
    );
    expect(completed.is_overdue).toBe(false);
  });
});
