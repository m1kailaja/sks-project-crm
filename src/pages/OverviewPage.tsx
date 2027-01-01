import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  ChevronUp,
  LifeBuoy,
  Pause,
  Play,
  Plus,
  Square,
  UserPlus,
} from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { InviteMemberDialog } from "@/components/InviteMemberDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CountUp,
  Digit,
  E_INOUT,
  E_OUT,
  E_P4,
  FernlyAvatar,
  FernlyCard,
  FernlyCardTitle,
  Highlight,
  Magnetic,
  ViewHead,
  cardV,
  picoForId,
  rowV,
  tintForId,
  useCountUp,
} from "@/components/fernly/primitives";
import type {
  Member,
  ClassSchedule,
  ProgressResponse,
  ProjectSummary,
  TaskItem,
} from "@/lib/types";
import { useLanguage } from "@/lib/i18n";
import { formatDeadline, formatShortDate } from "@/lib/utils";
import { expandClassSchedules, jakartaDateTime } from "@/lib/class-schedules";

export type AppTab =
  | "overview"
  | "my-tasks"
  | "calendar"
  | "projects"
  | "team"
  | "vault"
  | "help"
  | "settings"
  | "workspaces";

function StatCard({
  title,
  value,
  note,
  trend,
  hero,
  warn,
  area,
  onOpen,
}: {
  title: string;
  value: number;
  note: string;
  trend?: string;
  hero?: boolean;
  warn?: boolean;
  area: string;
  onOpen: () => void;
}) {
  const { t } = useLanguage();
  return (
    <FernlyCard
      as="article"
      area={area}
      lift
      className={`flex min-h-[150px] flex-col xl:min-h-[164px] ${hero ? "fy-hero" : ""}`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <h2 className="text-[14.5px] font-medium tracking-[-0.015em] sm:text-[16.5px]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onOpen}
          aria-label={t("Open {title}", { title })}
          className={`fy-focus grid h-[30px] w-[30px] flex-none cursor-pointer place-items-center rounded-full transition-[transform,background-color,color] duration-300 hover:rotate-45 sm:h-[38px] sm:w-[38px] ${
            hero
              ? "bg-[#f1f8f3] text-[var(--fy-950)] hover:bg-[var(--fy-400)]"
              : "shadow-[inset_0_0_0_1.5px_currentColor] hover:bg-foreground hover:text-card"
          }`}
        >
          <ArrowUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
        </button>
      </div>
      <p className="mb-2 mt-auto pt-3 text-[40px] font-semibold leading-none tracking-[-0.04em] sm:text-[48px]">
        <CountUp value={value} />
      </p>
      <p
        className={`flex items-center gap-1.5 text-[11.5px] sm:text-[13px] ${
          hero
            ? "text-[#b9e6cb]"
            : warn
              ? "font-medium text-[var(--fy-rose)]"
              : trend
                ? "text-muted-foreground"
                : "text-[var(--fy-text)]"
        }`}
      >
        {trend ? (
          <span className="inline-flex items-center gap-px rounded-[5px] px-1 text-[10.5px] leading-4 shadow-[inset_0_0_0_1px_currentColor]">
            {trend}
            <ChevronUp className="h-2.5 w-2.5" strokeWidth={2.6} />
          </span>
        ) : null}
        <span className="truncate">{note}</span>
      </p>
    </FernlyCard>
  );
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function AnalyticsBarsCard({ tasks }: { tasks: TaskItem[] }) {
  const { t } = useLanguage();
  const cardRef = useRef<HTMLElement | null>(null);
  const barRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const todayDow = new Date().getDay();
  const [sel, setSel] = useState(todayDow);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const id = useId();

  const bars = useMemo(() => {
    const now = new Date();
    now.setHours(12, 0, 0, 0);
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());

    const buckets = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(startOfWeek);
      day.setDate(startOfWeek.getDate() + i);
      const ymd = day.toISOString().slice(0, 10);
      const dueCount = tasks.filter((t) => t.due_date?.slice(0, 10) === ymd).length;
      const doneCount = tasks.filter(
        (t) =>
          t.status === "done" &&
          (t.updated_at?.slice(0, 10) === ymd || t.due_date?.slice(0, 10) === ymd)
      ).length;
      const activeCount = tasks.filter(
        (t) => t.updated_at?.slice(0, 10) === ymd && t.status !== "done"
      ).length;
      const weight = doneCount * 2 + activeCount + dueCount;
      return { i, ymd, dueCount, doneCount, activeCount, weight };
    });

    const maxWeight = Math.max(1, ...buckets.map((b) => b.weight));
    const hasWeekData = buckets.some((b) => b.weight > 0);

    return buckets.map((b) => {
      const isFuture = b.i > todayDow;
      const isToday = b.i === todayDow;
      const rawPct = hasWeekData
        ? Math.max(b.weight > 0 ? 32 : 20, Math.round((b.weight / maxWeight) * 96))
        : 0;

      const kind: "plan" | "mid" | "light" | "dark" =
        b.weight === 0 || isFuture
          ? "plan"
          : isToday
            ? "dark"
            : b.doneCount > 0
              ? "mid"
              : "light";

      const tip =
        b.weight === 0
          ? hasWeekData
            ? t("Open")
            : t("No activity")
          : b.doneCount > 0
            ? `${b.doneCount} ${t("done")}`
            : `${b.dueCount + b.activeCount} ${t("due")}`;

      return {
        d: t(DAY_LABELS[b.i]),
        full: t(DAY_FULL[b.i]),
        v: rawPct,
        kind,
        tip,
        hasWeekData,
      };
    });
  }, [tasks, todayDow, t]);

  useLayoutEffect(() => {
    const place = () => {
      const c = cardRef.current;
      const b = barRefs.current[sel];
      const t = tipRef.current;
      if (!c || !b || !t) return;
      const cr = c.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      setPos({
        x: Math.max(
          8,
          Math.min(
            cr.width - t.offsetWidth - 8,
            br.left + br.width / 2 - cr.left - t.offsetWidth / 2
          )
        ),
        y: br.top - cr.top - t.offsetHeight - 12,
      });
    };
    place();
    const c = cardRef.current;
    if (!c) return;
    const ro = new ResizeObserver(place);
    ro.observe(c);
    return () => ro.disconnect();
  }, [sel, ready, bars]);

  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 600);
    return () => window.clearTimeout(t);
  }, []);

  const current = bars[sel];

  return (
    <motion.section
      ref={(el: HTMLElement | null) => {
        cardRef.current = el;
      }}
      variants={cardV}
      style={{ gridArea: "an" }}
      aria-labelledby={`${id}-h`}
      className="relative flex min-w-0 flex-col rounded-[20px] bg-card p-[18px] shadow-[var(--fy-shadow)] sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <FernlyCardTitle id={`${id}-h`}>{t("Weekly Task Activity")}</FernlyCardTitle>
        <span className="text-xs text-muted-foreground">
          {bars[0]?.hasWeekData ? t("This week") : t("Task cadence")}
        </span>
      </div>
      <ol className="mt-8 grid min-h-[168px] flex-1 grid-cols-7 gap-2 sm:gap-3 xl:min-h-[150px]">
        {bars.map((bar, i) => (
          <li key={bar.full} className="grid min-w-0 grid-rows-[1fr_auto] gap-2.5">
            <button
              ref={(el) => {
                barRefs.current[i] = el;
              }}
              type="button"
              aria-label={`${bar.full}, ${bar.tip}`}
              aria-pressed={sel === i}
              onPointerEnter={() => setSel(i)}
              onFocus={() => setSel(i)}
              onClick={() => setSel(i)}
              style={{ height: `${bar.v}%` }}
              className="fy-focus relative min-h-10 w-full cursor-pointer self-end overflow-hidden rounded-full"
            >
              <motion.span
                initial={{ y: "101%" }}
                animate={{ y: "0%" }}
                transition={{ duration: 0.85, ease: E_P4, delay: 0.25 + i * 0.05 }}
                className={`absolute inset-0 rounded-[inherit] transition-[filter] hover:brightness-110 ${
                  bar.kind === "plan"
                    ? "fy-hatch"
                    : bar.kind === "mid"
                      ? "bg-[var(--fy-700)]"
                      : bar.kind === "light"
                        ? "bg-[var(--fy-400)]"
                        : "bg-[var(--fy-strong)]"
                }`}
              />
            </button>
            <span
              aria-hidden="true"
              className={`text-center text-sm ${
                sel === i ? "font-semibold text-foreground" : "text-[var(--fy-faint)]"
              }`}
            >
              {bar.d}
            </span>
          </li>
        ))}
      </ol>
      <motion.div
        ref={tipRef}
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{
          x: pos.x,
          y: pos.y,
          opacity: ready ? 1 : 0,
          scale: ready ? 1 : 0.8,
        }}
        transition={{
          x: { duration: 0.35, ease: E_OUT },
          y: { duration: 0.35, ease: E_OUT },
          opacity: { duration: 0.25 },
          scale: { type: "spring", bounce: 0, duration: 0.35 },
        }}
        className="fy-stem pointer-events-none absolute left-0 top-0 z-[2] whitespace-nowrap rounded-[7px] bg-card px-2 py-[3px] text-[11px] font-semibold shadow-[0_0_0_1px_var(--border),0_6px_16px_-8px_rgb(19_26_21/0.35)]"
      >
        {current.tip}
      </motion.div>
    </motion.section>
  );
}

function ProgressGauge({
  done,
  doing,
  todo,
}: {
  done: number;
  doing: number;
  todo: number;
}) {
  const { t } = useLanguage();
  const raw = useId();
  const pid = `fy-hatch-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const total = done + doing + todo;
  const share = (count: number) => (total ? (count / total) * 100 : 0);
  const pct = useCountUp(total ? Math.round(share(done)) : 0, {
    duration: 1.0,
    delay: 0.3,
  });

  let at = 0;
  const segs = (
    [
      { k: "done", val: done },
      { k: "doing", val: doing },
      { k: "todo", val: todo },
    ] as const
  ).map(({ k, val }) => {
    const len = share(val);
    const s = { k, len, off: -at };
    at += len;
    return s;
  });

  const stroke = {
    done: "var(--fy-700)",
    doing: "var(--fy-strong)",
    todo: `url(#${pid})`,
  };
  const D = "M32 120a98 98 0 0 1 196 0";

  return (
    <div className="relative mx-auto mt-3 grid w-full max-w-[290px] flex-1 place-items-end">
      <svg viewBox="0 0 260 142" className="h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          <pattern id={pid} patternUnits="userSpaceOnUse" width="8" height="8">
            <rect width="8" height="8" style={{ fill: "var(--card)" }} />
            <path
              d="M-2 2l4-4M0 8l8-8M6 10l4-4"
              style={{ stroke: "var(--fy-hatch)", strokeWidth: 2 }}
            />
          </pattern>
        </defs>
        <path
          d={D}
          pathLength={100}
          fill="none"
          strokeWidth={44}
          strokeLinecap="round"
          style={{ stroke: "var(--muted)" }}
        />
        {[...segs].reverse().map((s, i) => (
          <motion.path
            key={s.k}
            d={D}
            pathLength={100}
            fill="none"
            strokeWidth={44}
            strokeLinecap="round"
            style={{ stroke: stroke[s.k] }}
            initial={{ strokeDasharray: "0 100", strokeDashoffset: 0, opacity: 0 }}
            animate={{
              strokeDasharray: `${s.len} 100`,
              strokeDashoffset: s.off,
              opacity: s.len < 0.5 ? 0 : 1,
            }}
            transition={{ duration: 1.0, ease: E_INOUT, delay: 0.25 + (2 - i) * 0.08 }}
          />
        ))}
      </svg>
      <p className="absolute inset-x-0 bottom-0 grid justify-items-center">
        <span className="text-[42px] font-semibold leading-none tracking-[-0.05em] xl:text-[48px]">
          {total === 0 ? "—" : `${Math.round(pct)}%`}
        </span>
        <span className="mt-1 text-[13px] text-muted-foreground">
          {total === 0 ? t("No tasks yet") : t("Tasks Completed")}
        </span>
      </p>
    </div>
  );
}

const hms = (s: number) =>
  [s / 3600, (s % 3600) / 60, s % 60]
    .map((v) => String(Math.floor(v)).padStart(2, "0"))
    .join(":");

export function OverviewPage({
  me,
  q,
  progress,
  projects,
  members,
  tasks,
  classSchedules,
  elapsed,
  running,
  onTracker,
  onNavigate,
  onRefresh,
  dashboardWorkspaceId = "all",
  dashboardWorkspaces = [],
  onDashboardWorkspaceChange,
  adminDashboardLoading = false,
  adminDashboardError = null,
}: {
  me: Member;
  q: string;
  progress: ProgressResponse;
  projects: ProjectSummary[];
  members: Member[];
  tasks: TaskItem[];
  classSchedules: ClassSchedule[];
  elapsed: number;
  running: boolean;
  onTracker: (action: "toggle" | "stop") => void;
  onNavigate: (tab: AppTab) => void;
  onRefresh: () => Promise<void>;
  dashboardWorkspaceId?: string;
  dashboardWorkspaces?: Array<{ id: number; name: string }>;
  onDashboardWorkspaceChange?: (workspaceId: string) => void;
  adminDashboardLoading?: boolean;
  adminDashboardError?: string | null;
}) {
  const { t, language } = useLanguage();
  const isPM = me.role === "pm";
  const isSystemAdmin = me.is_system_admin === 1;
  const canManageDashboard =
    isPM && (!isSystemAdmin || dashboardWorkspaceId === String(me.workspace_id));
  const dashboardWorkspaceName =
    dashboardWorkspaceId === "all"
      ? t("General")
      : dashboardWorkspaces.find((workspace) => String(workspace.id) === dashboardWorkspaceId)?.name
        ?? "";
  const needle = q.trim().toLowerCase();
  const { summary } = progress;
  const todayDate = jakartaDateTime().date;
  const todayClasses = expandClassSchedules(classSchedules, todayDate, todayDate)
    .filter((classItem) => !needle || classItem.matkul.toLowerCase().includes(needle));
  const todayDeadlines = [
    ...tasks
      .filter((task) =>
        task.status !== "done"
        && task.due_date?.slice(0, 10) === todayDate
        && (isPM || task.assignee_ids.includes(me.id))
      )
      .map((task) => ({
        id: `task-${task.id}`,
        title: task.title,
        subtitle: task.workspace_name
          ? `${task.project_name} · ${task.workspace_name} · ${formatDeadline(task.due_date, language === "id" ? "id-ID" : "en-US")}`
          : `${task.project_name} · ${formatDeadline(task.due_date, language === "id" ? "id-ID" : "en-US")}`,
        target: "my-tasks" as const,
      })),
    ...projects
      .filter((project) => project.deadline?.slice(0, 10) === todayDate)
      .map((project) => ({
        id: `project-${project.id}`,
        title: project.name,
        subtitle: project.workspace_name
          ? `${t("Project deadline")} · ${project.workspace_name}`
          : t("Project deadline"),
        target: "projects" as const,
      })),
  ].filter((item) => !needle || `${item.title} ${item.subtitle}`.toLowerCase().includes(needle));

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const doingCount = tasks.filter((t) => t.status === "doing").length;
  const todoCount = tasks.filter((t) => t.status === "todo").length;

  const myTasks = tasks.filter((t) => t.assignee_ids.includes(me.id));
  const myOpenCount = myTasks.filter((t) => t.status !== "done").length;
  const myDoneCount = myTasks.filter((t) => t.status === "done").length;
  const myOverdueCount = myTasks.filter((t) => t.is_overdue).length;

  const plist = projects.filter(
    (p) =>
      !needle ||
      p.name.toLowerCase().includes(needle) ||
      (p.semester ?? "").toLowerCase().includes(needle)
  );

  const memberList = progress.members.filter(
    (m) =>
      !needle ||
      `${m.name} ${m.username ?? ""} ${m.open_tasks.map((t) => t.title).join(" ")}`
        .toLowerCase()
        .includes(needle)
  );

  const urgentTask = useMemo(() => {
    const scope = isPM
      ? tasks.filter((t) => t.status !== "done")
      : myTasks.filter((t) => t.status !== "done");
    return [...scope].sort((a, b) => {
      if (a.is_overdue !== b.is_overdue) return a.is_overdue ? -1 : 1;
      if (b.days_overdue !== a.days_overdue) return b.days_overdue - a.days_overdue;
      return (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    })[0];
  }, [isPM, tasks, myTasks]);

  const digits = hms(elapsed).replace(/:/g, "").split("").map(Number);
  const hasRunningProject = projects.some((project) => project.doing > 0);

  return (
    <>
      <ViewHead
        title={t("Dashboard")}
        sub={
          isSystemAdmin
            ? dashboardWorkspaceId === "all"
              ? t("General overview across all active groups.")
              : t("Focused dashboard for {group}.", { group: dashboardWorkspaceName })
            : isPM
            ? t("Welcome back, {name}. Everything your team is shipping, in one calm place.", { name: me.name })
            : t("Welcome back, {name}. Track your assignments, deadlines, and team progress.", { name: me.name })
        }
        id="fy-h-overview"
      >
        {isSystemAdmin && onDashboardWorkspaceChange && (
          <Select
            value={dashboardWorkspaceId}
            onValueChange={onDashboardWorkspaceChange}
          >
            <SelectTrigger
              className="h-11 w-52 rounded-full bg-card"
              aria-label={t("Dashboard group")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("General — all active groups")}</SelectItem>
              {dashboardWorkspaces.map((workspace) => (
                <SelectItem key={workspace.id} value={String(workspace.id)}>
                  {workspace.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {canManageDashboard ? (
          <>
            <CreateProjectDialog
              onCreated={onRefresh}
              trigger={
                <Magnetic className="fy-primary">
                  <Plus className="h-5 w-5" />
                  {t("Add Project")}
                </Magnetic>
              }
            />
            <InviteMemberDialog
              trigger={
                <Magnetic className="fy-ghost">
                  <UserPlus className="h-5 w-5" />
                  {t("Invite Member")}
                </Magnetic>
              }
            />
          </>
        ) : (
          <>
            <Magnetic className="fy-primary" onClick={() => onNavigate("my-tasks")}>
              <CalendarDays className="h-5 w-5" />
              {t("Open Tasks")}
            </Magnetic>
            <Magnetic className="fy-ghost" onClick={() => onNavigate("help")}>
              <LifeBuoy className="h-5 w-5" />
              {t("Ask for help")}
            </Magnetic>
          </>
        )}
      </ViewHead>

      {isSystemAdmin && adminDashboardLoading && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {t("Loading dashboard data…")}
        </p>
      )}
      {isSystemAdmin && adminDashboardError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
        >
          {adminDashboardError}
        </p>
      )}

      <div className={`fy-grid${hasRunningProject ? "" : " fy-grid-no-activity"}`}>
        <StatCard
          area="s1"
          hero
          title={t("Total Projects")}
          value={summary.total_projects}
          trend={`${summary.total_members}`}
          note={t("teammates active")}
          onOpen={() => onNavigate("projects")}
        />
        <StatCard
          area="s2"
          title={t(isPM ? "Completed Tasks" : "Your Done Tasks")}
          value={isPM ? summary.done_tasks : myDoneCount}
          trend={
            (isPM
              ? summary.percentage
              : myTasks.length
                ? Math.round((myDoneCount / myTasks.length) * 100)
                : null) !== null
              ? `${
                  isPM
                    ? summary.percentage
                    : Math.round((myDoneCount / myTasks.length) * 100)
                }%`
              : undefined
          }
          note={
            (isPM ? summary.total_tasks : myTasks.length) === 0
              ? t("No tasks yet")
              : t("of assigned tasks")
          }
          onOpen={() => onNavigate("my-tasks")}
        />
        <StatCard
          area="s3"
          title={t(isPM ? "Open Tasks" : "Your Open Tasks")}
          value={isPM ? summary.open_tasks : myOpenCount}
          note={
            summary.stale_tasks > 0
              ? `${summary.stale_tasks} ${t("stale (3d+ idle)")}`
              : t("Moving on track")
          }
          onOpen={() => onNavigate("my-tasks")}
        />
        <StatCard
          area="s4"
          title={t(isPM ? "Overdue Tasks" : "Your Overdue")}
          value={isPM ? summary.overdue_tasks : myOverdueCount}
          warn={(isPM ? summary.overdue_tasks : myOverdueCount) > 0}
          note={
            (isPM ? summary.overdue_tasks : myOverdueCount) > 0
              ? isPM
                ? t(
                    summary.late_members === 1
                      ? "{count} member overdue"
                      : "{count} members overdue",
                    { count: summary.late_members }
                  )
                : t("Needs attention")
              : t("Everyone on schedule")
          }
          onOpen={() => onNavigate(isPM ? "team" : "my-tasks")}
        />

        {hasRunningProject && <AnalyticsBarsCard tasks={tasks} />}

        {/* Reminders / Urgent Next Deadline */}
        <FernlyCard area={hasRunningProject ? "re" : "an"} className="flex flex-col" label={t("Next priority")}>
          <FernlyCardTitle>{t("Reminders")}</FernlyCardTitle>
          {urgentTask ? (
            <>
              <p
                className={`mt-4 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] ${
                  urgentTask.is_overdue
                    ? "text-[var(--fy-rose)]"
                    : "text-[var(--fy-text)]"
                }`}
              >
                {urgentTask.is_overdue ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t("Overdue · {days}d late", { days: urgentTask.days_overdue })}
                  </>
                ) : (
                  <span>{t("Up next")}</span>
                )}
              </p>
              <p className="mt-1.5 text-[20px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--fy-text)] xl:text-[21px]">
                {urgentTask.title}
              </p>
              <p className="mb-5 mt-2 text-[13.5px] text-muted-foreground">
                {urgentTask.project_name}
                {isSystemAdmin && dashboardWorkspaceId === "all" && urgentTask.workspace_name
                  ? ` · ${urgentTask.workspace_name}`
                  : ""}
                {" · "}{t("Due")}{" "}
                {urgentTask.due_date
                  ? formatDeadline(urgentTask.due_date, language === "id" ? "id-ID" : "en-US")
                  : t("No due date")}
              </p>
            </>
          ) : (
            <>
              <p className="mt-5 text-[20px] font-semibold leading-[1.2] tracking-[-0.025em] text-[var(--fy-text)]">
                {t("All caught up")}
              </p>
              <p className="mb-5 mt-2 text-[13.5px] text-muted-foreground">
                {t("No urgent tasks waiting right now. Check the calendar for upcoming deadlines.")}
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate(urgentTask ? "my-tasks" : "calendar")}
            className="fy-primary fy-focus mt-auto inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-[15px] font-medium"
          >
            {urgentTask ? t("Open task board") : t("Open calendar")}
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </FernlyCard>

        <FernlyCard area="td" className="flex flex-col" label={t("Today")}>
          <FernlyCardTitle>{t("Today")}</FernlyCardTitle>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <section aria-label={t("Classes today")}>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Clock3 className="size-4 text-[var(--fy-700)]" />
                {t("Classes today")}
              </h3>
              {todayClasses.length ? (
                <ul className="mt-2 grid gap-2">
                  {todayClasses.map((classItem) => (
                    <li key={`${classItem.id}-${classItem.occurrence_date}`}>
                      <button
                        type="button"
                        onClick={() => onNavigate("calendar")}
                        className="fy-focus w-full rounded-xl bg-muted p-2.5 text-left transition-colors hover:bg-[var(--fy-soft)]"
                      >
                        <span className="block truncate text-sm font-semibold">{classItem.matkul}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {classItem.start_time} WIB
                          {isSystemAdmin && dashboardWorkspaceId === "all" && classItem.workspace_name
                            ? ` · ${classItem.workspace_name}`
                            : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t("No classes scheduled for today.")}</p>
              )}
            </section>
            <section aria-label={t("Deadlines today")}>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="size-4 text-[var(--fy-700)]" />
                {t("Deadlines today")}
              </h3>
              {todayDeadlines.length ? (
                <ul className="mt-2 grid gap-2">
                  {todayDeadlines.map((deadline) => (
                    <li key={deadline.id}>
                      <button
                        type="button"
                        onClick={() => onNavigate(deadline.target)}
                        className="fy-focus w-full rounded-xl bg-muted p-2.5 text-left transition-colors hover:bg-[var(--fy-soft)]"
                      >
                        <span className="block truncate text-sm font-semibold">{deadline.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {deadline.subtitle}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t("No deadlines for today.")}</p>
              )}
            </section>
          </div>
        </FernlyCard>

        {/* Right rail: Projects list + Focus Tracker */}
        <div className="fy-side">
          <FernlyCard area="pr" className="fy-grow flex flex-col" label={t("Projects")}>
            <div className="flex items-center justify-between gap-3">
              <FernlyCardTitle>{t("Projects")}</FernlyCardTitle>
              {canManageDashboard ? (
                <CreateProjectDialog
                  onCreated={onRefresh}
                  trigger={
                    <button
                      type="button"
                      className="fy-chip fy-focus inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors"
                    >
                      <Plus className="h-[15px] w-[15px]" strokeWidth={2} />
                      {t("New")}
                    </button>
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(isSystemAdmin ? "workspaces" : "projects")}
                  className="fy-chip fy-focus inline-flex h-9 flex-none cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors"
                >
                  {t(isSystemAdmin ? "Manage groups" : "All")}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <ul className="fy-scroll mt-4 grid max-h-[250px] gap-3.5 overflow-y-auto overscroll-contain pr-1">
              <AnimatePresence initial={false}>
                {plist.map((p, i) => (
                  <motion.li
                    key={p.id}
                    layout="position"
                    custom={i}
                    variants={rowV}
                    exit={{ opacity: 0, x: 14, transition: { duration: 0.2 } }}
                    className="flex items-center gap-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate("projects")}
                      className="fy-focus -m-1 flex w-full cursor-pointer items-center gap-3.5 rounded-xl p-1 text-left transition-colors hover:bg-muted"
                    >
                      <span
                        aria-hidden="true"
                        className={`fy-pico fy-pico-${picoForId(p.id)}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium leading-[1.3]">
                          <Highlight text={p.name} q={q} />
                        </span>
                        {isSystemAdmin && dashboardWorkspaceId === "all" && p.workspace_name && (
                          <span className="mt-0.5 block truncate text-[11px] font-semibold text-[var(--fy-700)]">
                            {p.workspace_name}
                          </span>
                        )}
                        <span className="block text-xs text-[var(--fy-faint)]">
                          {p.deadline
                            ? `${t("Due")} ${formatShortDate(p.deadline, language === "id" ? "id-ID" : "en-US")}`
                            : p.semester || t("No deadline")}
                          {p.total > 0 && p.percentage !== null
                            ? ` · ${p.percentage}%`
                            : ` · ${t("No tasks yet")}`}
                        </span>
                      </span>
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            {plist.length === 0 ? (
              <p className="mt-3 text-[13.5px] text-[var(--fy-faint)]">
                {projects.length === 0
                  ? t("No projects yet.")
                  : t("No projects match your search.")}
              </p>
            ) : null}
          </FernlyCard>

          <motion.section
            variants={cardV}
            style={{ gridArea: "tr" }}
            aria-label={t("Focus time tracker")}
            className="fy-swirl flex min-h-[200px] flex-col rounded-[20px] p-[18px] shadow-[var(--fy-shadow)] sm:p-5"
          >
            <h2 className="text-[18px] font-medium tracking-[-0.02em]">
              {t("Focus Tracker")}
            </h2>
            <p
              role="timer"
              aria-label={t("Tracked time {time}", { time: hms(elapsed) })}
              className="mt-auto flex justify-center pt-3 text-center text-[40px] font-semibold tracking-[-0.02em] xl:text-[42px]"
            >
              <span aria-hidden="true" className="flex">
                {digits.map((d, i) => (
                  <span key={i} className="flex">
                    {i === 2 || i === 4 ? (
                      <span className="px-[0.02em]">:</span>
                    ) : null}
                    <Digit d={d} />
                  </span>
                ))}
              </span>
            </p>
            <div className="mt-3 flex justify-center gap-3.5">
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onTracker("toggle")}
                aria-label={t(running ? "Pause timer" : "Start timer")}
                className="grid h-[50px] w-[50px] cursor-pointer place-items-center rounded-full bg-[#f1f8f3] text-[var(--fy-950)] outline-none focus-visible:shadow-[0_0_0_3px_var(--fy-deep),0_0_0_5px_#f1f8f3]"
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={running ? "p" : "s"}
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={{ type: "spring", bounce: 0, duration: 0.35 }}
                  >
                    {running ? (
                      <Pause className="h-5 w-5" fill="currentColor" strokeWidth={0} />
                    ) : (
                      <Play
                        className="h-5 w-5 translate-x-px"
                        fill="currentColor"
                        strokeWidth={0}
                      />
                    )}
                  </motion.span>
                </AnimatePresence>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onTracker("stop")}
                aria-label={t("Stop and reset timer")}
                className="grid h-[50px] w-[50px] cursor-pointer place-items-center rounded-full bg-[#d63a3a] text-[#f1f8f3] outline-none focus-visible:shadow-[0_0_0_3px_var(--fy-deep),0_0_0_5px_#f1f8f3]"
              >
                <Square className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={0} />
              </motion.button>
            </div>
          </motion.section>
        </div>

        {/* Team Collaboration */}
        <FernlyCard area="tm" label={t("Team collaboration")}>
          <div className="flex items-center justify-between gap-3">
            <FernlyCardTitle>{t("Team Collaboration")}</FernlyCardTitle>
            {canManageDashboard ? (
              <CreateTaskDialog
                projects={projects}
                members={members}
                onCreated={onRefresh}
                trigger={
                  <button
                    type="button"
                    disabled={projects.length === 0 || members.length === 0}
                    className="fy-chip fy-focus inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors disabled:opacity-50"
                  >
                    <Plus className="h-[15px] w-[15px]" strokeWidth={2} />
                    {t("Assign")}
                  </button>
                }
              />
            ) : (
              <button
                type="button"
                onClick={() => onNavigate(isSystemAdmin ? "workspaces" : "team")}
                className="fy-chip fy-focus inline-flex h-9 flex-none cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors"
              >
                {t(isSystemAdmin ? "Manage groups" : "Team")}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <ul className="mt-4 grid gap-3">
            <AnimatePresence initial={false}>
              {memberList.slice(0, 5).map((m, i) => {
                const state =
                  m.overdue > 0
                    ? "late"
                    : m.total > 0 && m.done === m.total
                      ? "done"
                      : m.doing > 0
                        ? "prog"
                        : "pend";
                const pillCls = {
                  done: "text-[var(--fy-text)] bg-[var(--fy-soft)]",
                  prog: "text-[var(--fy-amber)] bg-[var(--fy-amber-bg)]",
                  pend: "text-muted-foreground bg-muted",
                  late: "text-[var(--fy-rose)] bg-[var(--fy-rose-bg)]",
                }[state];
                const pillTxt = {
                  done: t("Completed"),
                  prog: t("In Progress"),
                  pend: m.total === 0 ? t("No tasks") : t("To do"),
                  late: t("Overdue · {count}", { count: m.overdue }),
                }[state];
                const activeTask = m.open_tasks[0]?.title;

                return (
                  <motion.li
                    key={m.id}
                    layout="position"
                    custom={i + 2}
                    variants={rowV}
                    exit={{ opacity: 0, x: 14, transition: { duration: 0.2 } }}
                    className="flex items-center gap-3.5"
                  >
                    <FernlyAvatar name={m.name} tint={tintForId(m.id)} size={42} />
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-[15px] font-medium">
                        <Highlight text={m.name} q={q} />
                        {m.role === "pm" ? (
                          <span className="ml-1.5 text-[11px] font-semibold text-[var(--fy-text)]">
                            PM
                          </span>
                        ) : null}
                        {isSystemAdmin && dashboardWorkspaceId === "all" && m.workspace_name && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[var(--fy-700)]">
                            · {m.workspace_name}
                          </span>
                        )}
                      </span>
                      <span className="truncate text-[12.5px] text-[var(--fy-faint)]">
                        {activeTask ? (
                          <>
                            {t("Working on")}{" "}
                            <b className="font-semibold text-foreground">{activeTask}</b>
                          </>
                        ) : m.total === 0 ? (
                          t("No tasks assigned yet")
                        ) : (
                          t("Finished all {count} tasks", { count: m.total })
                        )}
                      </span>
                    </span>
                    <span
                      className={`flex-none rounded-md px-2 py-0.5 text-[11px] font-medium shadow-[inset_0_0_0_1px_currentColor] ${pillCls}`}
                    >
                      {pillTxt}
                    </span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {memberList.length === 0 ? (
            <p className="mt-3 text-[13.5px] text-[var(--fy-faint)]">
              {t("No teammates match your search")}
            </p>
          ) : null}
        </FernlyCard>

        {/* Project Progress Gauge */}
        <FernlyCard area="pg" className="flex flex-col" label={t("Project progress")}>
          <FernlyCardTitle>{t("Project Progress")}</FernlyCardTitle>
          <ProgressGauge done={doneCount} doing={doingCount} todo={todoCount} />
          <ul className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px] text-muted-foreground">
            <li className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 rounded-full bg-[var(--fy-700)]"
              />
              {t("Done")} ({doneCount})
            </li>
            <li className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 rounded-full bg-[var(--fy-strong)]"
              />
              {t("Doing")} ({doingCount})
            </li>
            <li className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="fy-sw-hatch h-3.5 w-3.5 rounded-full"
              />
              {t("To do")} ({todoCount})
            </li>
          </ul>
        </FernlyCard>
      </div>
    </>
  );
}
