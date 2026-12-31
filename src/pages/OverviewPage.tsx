import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Hourglass,
  ListTodo,
  Trash2,
  Users,
} from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { OverdueBadge, StaleBadge } from "@/components/OverdueBadge";
import { ProgressBar } from "@/components/ProgressBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  Member,
  ProgressResponse,
  ProjectSummary,
  TaskItem,
} from "@/lib/types";
import { formatShortDate, getInitials, isSafeHttpUrl } from "@/lib/utils";

export function OverviewPage({
  me,
  progress,
  projects,
  members,
  tasks,
  onNavigate,
  onRefresh,
  onDeleteTask,
}: {
  me: Member;
  progress: ProgressResponse;
  projects: ProjectSummary[];
  members: Member[];
  tasks: TaskItem[];
  onNavigate: (tab: "overview" | "my-tasks" | "projects" | "team" | "vault" | "help") => void;
  onRefresh: () => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
}) {
  const isPM = me.role === "pm";
  const { summary } = progress;
  const lateMembers = progress.members.filter((m) => m.overdue > 0);
  const myTasks = tasks.filter((task) => task.assignee_ids.includes(me.id));
  const myOpenTasks = myTasks.filter((task) => task.status !== "done");
  const myDoneTasks = myTasks.filter((task) => task.status === "done").length;
  const myOverdueTasks = myTasks.filter((task) => task.is_overdue);
  const myStaleTasks = myTasks.filter((task) => task.is_stale);
  const myCompletion = myTasks.length === 0
    ? null
    : Math.round((myDoneTasks / myTasks.length) * 100);
  const attentionTasks = tasks
    .filter((task) => task.status !== "done" && (isPM || task.assignee_ids.includes(me.id)))
    .sort((a, b) => {
      if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
      if (b.days_overdue !== a.days_overdue) return b.days_overdue - a.days_overdue;
      return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    })
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back, {me.name}</h1>
          <p className="text-sm text-muted-foreground">
            {isPM
              ? "Here is the team workload, project progress, and work that needs your attention."
              : "Here are your assignments, deadlines, and the latest team progress."}
          </p>
        </div>
        {isPM ? (
          <div className="flex flex-wrap items-center gap-2">
            <CreateProjectDialog triggerVariant="outline" onCreated={onRefresh} />
            <CreateTaskDialog
              projects={projects}
              members={members}
              triggerLabel="Add task"
              onCreated={onRefresh}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => onNavigate("my-tasks")}>
              <ListTodo className="size-4" />
              My tasks
            </Button>
            <Button onClick={() => onNavigate("help")}>
              <Users className="size-4" />
              Ask for help
            </Button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="gap-2 py-4">
          <CardHeader className="pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{isPM ? "Team completion" : "Your completion"}</span>
              <CheckCircle2 className="size-4 text-emerald-600" />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-semibold tabular-nums">
              {(isPM ? summary.percentage : myCompletion) === null
                ? "—"
                : `${isPM ? summary.percentage : myCompletion}%`}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isPM
                ? summary.total_tasks === 0
                  ? "No tasks yet"
                  : `${summary.done_tasks} of ${summary.total_tasks} tasks done`
                : myTasks.length === 0
                  ? "No tasks assigned yet"
                  : `${myDoneTasks} of ${myTasks.length} assigned tasks done`}
            </p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{isPM ? "Team overdue" : "Your overdue"}</span>
              <AlertTriangle
                className={
                  (isPM ? summary.overdue_tasks : myOverdueTasks.length) > 0
                    ? "size-4 text-rose-600"
                    : "size-4 text-slate-400"
                }
              />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-semibold tabular-nums">
              {isPM ? summary.overdue_tasks : myOverdueTasks.length}
            </div>
            <p className="text-xs text-muted-foreground">
              {isPM
                ? summary.late_members === 0
                  ? "Everyone is on schedule"
                  : `${summary.late_members} teammate${summary.late_members > 1 ? "s" : ""} need attention`
                : myOverdueTasks.length === 0
                  ? "You are on schedule"
                  : "Review the overdue items below"}
            </p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{isPM ? "Team open tasks" : "Your open tasks"}</span>
              <ListTodo className="size-4 text-indigo-600" />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-semibold tabular-nums">
              {isPM ? summary.open_tasks : myOpenTasks.length}
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Hourglass className="size-3 text-amber-600" />
              <span className="tabular-nums">
                {isPM ? summary.stale_tasks : myStaleTasks.length} stale (3d+ idle)
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Projects</span>
              <FolderKanban className="size-4 text-sky-600" />
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="text-2xl font-semibold tabular-nums">
              {summary.total_projects}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {isPM ? `${summary.total_members} teammates` : `${myTasks.length} tasks assigned to you`}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Late Teammates Alert — find who is late in under 1 minute */}
      {isPM && lateMembers.length > 0 ? (
        <Card className="border-rose-200 bg-rose-50/50 py-4 gap-3">
          <CardHeader className="pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm text-rose-900">
                <AlertTriangle className="size-4 text-rose-600" />
                <span>
                  Needs Attention: {lateMembers.length} teammate
                  {lateMembers.length > 1 ? "s have" : " has"} overdue tasks
                </span>
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                className="border-rose-200 bg-white text-rose-800 hover:bg-rose-50"
                onClick={() => onNavigate("team")}
              >
                <Users className="size-3.5" />
                <span>View Team</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {lateMembers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onNavigate("team")}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-left text-xs shadow-xs transition-colors hover:border-rose-300 hover:bg-rose-50"
                >
                  <Avatar className="size-6">
                    <AvatarFallback className="bg-rose-100 text-rose-800 text-[10px]">
                      {getInitials(m.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-medium text-foreground">{m.name}</span>
                  <Badge variant="destructive" className="text-[11px] px-2 py-0">
                    Overdue · {m.overdue}
                  </Badge>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : isPM ? (
        <Card className="border-emerald-200 bg-emerald-50/50 py-3.5">
          <CardContent className="flex items-center justify-between gap-2 text-sm text-emerald-900">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 text-emerald-600" />
              All clear — no overdue tasks across the team right now.
            </span>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Priority / Open Tasks Table */}
        <Card className="xl:col-span-2 gap-3">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">
                {isPM ? "Team task watchlist" : "Your tasks to focus on"}
              </CardTitle>
              <CardDescription>
                {isPM
                  ? "Open assignments are ordered by urgency so blockers are easy to spot."
                  : "Your open assignments are ordered by urgency, with overdue work first."}
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("my-tasks")}>
              <span>My Tasks</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {attentionTasks.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                {isPM
                  ? "No open tasks right now. Everything assigned is done!"
                  : myTasks.length === 0
                    ? "No tasks assigned to you yet. Ask your PM if you are expecting work."
                    : "Your assigned tasks are all done. Great work!"}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Due</TableHead>
                    {isPM && <TableHead className="w-12 text-right">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attentionTasks.map((task) => (
                    <TableRow key={task.id}>
                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">
                              {task.title}
                            </span>
                            {isSafeHttpUrl(task.proof_url) && (
                              <a
                                href={task.proof_url!}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline"
                              >
                                Proof
                                <ExternalLink className="size-3" />
                              </a>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{task.project_name}</span>
                            {task.assignee_names.length > 1 && (
                              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                Shared · {task.assignee_names.length}
                              </Badge>
                            )}
                            <OverdueBadge
                              isOverdue={task.is_overdue}
                              daysOverdue={task.days_overdue}
                            />
                            <StaleBadge
                              isStale={task.is_stale}
                              daysSinceUpdate={task.days_since_update}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Avatar className="size-6">
                            <AvatarFallback className="text-[10px]">
                              {getInitials(task.assignee_name)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-xs font-medium">
                            {task.assignee_name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={task.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                        {formatShortDate(task.due_date)}
                      </TableCell>
                      {isPM && (
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete task ${task.title}`}
                            className="text-muted-foreground hover:text-rose-600"
                            onClick={() => onDeleteTask(task.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Project Progress Cards */}
        <Card className="gap-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">Project Progress</CardTitle>
              <CardDescription>Updated live on every task change.</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("projects")}>
              <span>All</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {progress.projects.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No projects yet.
              </p>
            ) : (
              progress.projects.map((p) => (
                <div
                  key={p.id}
                  className="space-y-2 rounded-lg border bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{p.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.semester || "No semester"} · Due{" "}
                        {p.deadline ? formatShortDate(p.deadline) : "TBD"}
                      </p>
                    </div>
                    {p.overdue > 0 && (
                      <Badge variant="destructive" className="text-[11px]">
                        Overdue · {p.overdue}
                      </Badge>
                    )}
                  </div>
                  <ProgressBar
                    done={p.done}
                    total={p.total}
                    percentage={p.percentage}
                    compact
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
