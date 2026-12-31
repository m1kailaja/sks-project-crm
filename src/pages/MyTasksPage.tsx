import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Link2,
  Search,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { OverdueBadge, StaleBadge } from "@/components/OverdueBadge";
import { ProgressBar } from "@/components/ProgressBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Member, TaskItem, TaskStatus } from "@/lib/types";
import { formatShortDate, isSafeHttpUrl } from "@/lib/utils";

type FilterKey = "all" | "overdue";
const TASK_COLUMNS: Array<{ status: TaskStatus; label: string; detail: string }> = [
  { status: "todo", label: "To do", detail: "Ready to start" },
  { status: "doing", label: "In progress", detail: "Work underway" },
  { status: "done", label: "Done", detail: "Completed tasks" },
];

export function MyTasksPage({
  me,
  tasks,
  onUpdateTask,
  onDeleteTask,
}: {
  me: Member;
  tasks: TaskItem[];
  onUpdateTask: (
    task: TaskItem,
    payload: { status?: TaskStatus; proof_url?: string | null }
  ) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
}) {
  const isPM = me.role === "pm";
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [editingProofId, setEditingProofId] = useState<number | null>(null);
  const [proofDraft, setProofDraft] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const myTasks = tasks.filter((t) => t.assignee_ids.includes(me.id));
  const total = myTasks.length;
  const done = myTasks.filter((t) => t.status === "done").length;
  const percentage = total === 0 ? null : Math.round((done / total) * 100);

  const visibleTasks = myTasks.filter((task) => {
    if (filter === "overdue" && !task.is_overdue) return false;
    const query = search.trim().toLowerCase();
    return !query || task.title.toLowerCase().includes(query) || task.project_name.toLowerCase().includes(query);
  });

  async function handleStatusChange(task: TaskItem, nextStatus: TaskStatus) {
    setLocalError(null);
    setSavingId(task.id);
    try {
      await onUpdateTask(task, { status: nextStatus });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not update task.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleSaveProof(task: TaskItem) {
    setLocalError(null);
    setSavingId(task.id);
    try {
      await onUpdateTask(task, { proof_url: proofDraft.trim() || null });
      setEditingProofId(null);
      setProofDraft("");
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not save proof link.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My task board</h1>
          <p className="text-sm text-muted-foreground">
            See every task assigned to you, move it forward, and keep teammates in sync.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <ProgressBar done={done} total={total} percentage={percentage} />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">Open tasks</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{myTasks.filter((task) => task.status !== "done").length}</p>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">In progress</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{myTasks.filter((task) => task.status === "doing").length}</p>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">Overdue</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${myTasks.some((task) => task.is_overdue) ? "text-rose-700" : ""}`}>
            {myTasks.filter((task) => task.is_overdue).length}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search your tasks"
            className="pl-9"
            placeholder="Search task or project"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as FilterKey)}>
          <TabsList>
            <TabsTrigger value="all">All ({myTasks.length})</TabsTrigger>
            <TabsTrigger value="overdue">
              <CalendarDays className="size-3.5" />
              Overdue ({myTasks.filter((task) => task.is_overdue).length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {localError && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700"
        >
          {localError}
        </p>
      )}

      {myTasks.length === 0 ? (
        <Card className="py-12">
          <CardContent className="text-center space-y-1">
            <CheckCircle2 className="mx-auto size-8 text-muted-foreground/50" />
            <p className="font-medium">
              No tasks assigned yet
            </p>
            <p className="text-sm text-muted-foreground">
              {isPM
                ? "Use Add a task in the sidebar to assign work to yourself or teammates."
                : "When your PM assigns work to you, it will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : visibleTasks.length === 0 ? (
        <Card className="py-10">
          <CardContent className="text-center space-y-1">
            <p className="font-medium">No tasks match this view</p>
            <p className="text-sm text-muted-foreground">Clear the search or switch back to All tasks.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {TASK_COLUMNS.map((column) => {
            const columnTasks = visibleTasks.filter((task) => task.status === column.status);
            return (
              <section key={column.status} className="rounded-xl border bg-muted/40 p-3">
                <header className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div>
                    <h2 className="text-sm font-semibold">{column.label}</h2>
                    <p className="text-[11px] text-muted-foreground">{column.detail}</p>
                  </div>
                  <span className="flex size-7 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums">
                    {columnTasks.length}
                  </span>
                </header>
                <div className="space-y-3">
                  {columnTasks.length === 0 ? (
                    <p className="rounded-lg border border-dashed bg-card/60 px-3 py-6 text-center text-xs text-muted-foreground">
                      Nothing here yet
                    </p>
                  ) : columnTasks.map((task) => {
            const isEditingProof = editingProofId === task.id;
            const isBusy = savingId === task.id;

            return (
              <Card
                key={task.id}
                className={
                  task.is_overdue
                    ? "border-rose-200 bg-rose-50/20 py-4 gap-3"
                    : "py-4 gap-3"
                }
              >
                <CardHeader className="pb-0">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">{task.title}</CardTitle>
                        <StatusBadge status={task.status} />
                        <OverdueBadge
                          isOverdue={task.is_overdue}
                          daysOverdue={task.days_overdue}
                        />
                        <StaleBadge
                          isStale={task.is_stale}
                          daysSinceUpdate={task.days_since_update}
                        />
                      </div>
                      <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span>{task.project_name}</span>
                        {task.assignee_names.length > 1 && (
                          <span>Shared with {task.assignee_names.filter((name) => name !== me.name).join(", ")}</span>
                        )}
                        <span>Due: {formatShortDate(task.due_date)}</span>
                        {isSafeHttpUrl(task.proof_url) && (
                          <a
                            href={task.proof_url!}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <ExternalLink className="size-3" />
                            <span>View proof link</span>
                          </a>
                        )}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {task.status === "todo" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(task, "doing")}
                          >
                            <span>Start</span>
                            <ArrowRight className="size-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(task, "done")}
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span>Mark Done</span>
                          </Button>
                        </>
                      )}

                      {task.status === "doing" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(task, "todo")}
                          >
                            <span>Back to To do</span>
                          </Button>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(task, "done")}
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span>Mark Done</span>
                          </Button>
                        </>
                      )}

                      {task.status === "done" && isPM && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleStatusChange(task, "doing")}
                        >
                          <RotateCcw className="size-3.5" />
                          <span>Reopen</span>
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => {
                          if (isEditingProof) {
                            setEditingProofId(null);
                          } else {
                            setEditingProofId(task.id);
                            setProofDraft(task.proof_url ?? "");
                          }
                        }}
                      >
                        <Link2 className="size-3.5" />
                        <span>{task.proof_url ? "Edit proof" : "Add proof"}</span>
                      </Button>

                      {isPM && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="text-muted-foreground hover:text-rose-600"
                          aria-label={`Delete task ${task.title}`}
                          onClick={() => onDeleteTask(task.id)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                {isEditingProof && (
                  <CardContent className="border-t pt-3">
                    <form
                      className="flex flex-col gap-2 sm:flex-row sm:items-end"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveProof(task);
                      }}
                    >
                      <div className="flex-1 space-y-1">
                        <Label htmlFor={`proof-${task.id}`} className="text-xs">
                          Optional proof link (PR, Doc, Drive, or demo URL)
                        </Label>
                        <Input
                          id={`proof-${task.id}`}
                          type="url"
                          placeholder="https://github.com/... or https://drive.google.com/..."
                          value={proofDraft}
                          onChange={(e) => setProofDraft(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button type="submit" size="sm" disabled={isBusy}>
                          Save link
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingProofId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                )}
              </Card>
                  );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
