import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useAnimate,
  useReducedMotion,
} from "motion/react";
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarDays,
  Ellipsis,
  Flag,
  FolderArchive,
  FolderKanban,
  Hourglass,
  LayoutDashboard,
  LifeBuoy,
  Moon,
  Search,
  Settings,
  SquareCheckBig,
  Sun,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { CelebrationOverlay } from "@/components/Celebration";
import { AppSkeleton } from "@/components/AppSkeleton";
import {
  E_IN,
  E_INOUT,
  E_OUT,
  FernlyAvatar,
  FernlyLogo,
  tintForId,
  viewV,
} from "@/components/fernly/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  api,
  ApiError,
  setStoredDevEmail,
  setStoredWorkspaceContext,
} from "@/lib/api";
import type {
  AdminDashboardData,
  ClassSchedule,
  Member,
  ProgressResponse,
  ProjectSummary,
  TaskItem,
  TaskStatus,
} from "@/lib/types";
import { isClassScheduledOn, jakartaDateTime } from "@/lib/class-schedules";
import { CalendarPage } from "@/pages/CalendarPage";
import { useLanguage } from "@/lib/i18n";
import { HelpPage } from "@/pages/HelpPage";
import { MyTasksPage } from "@/pages/MyTasksPage";
import { OverviewPage, type AppTab } from "@/pages/OverviewPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { LandingPage, LoginPage, SetupPage } from "@/pages/PublicPages";
import { SettingsPage } from "@/pages/SettingsPage";
import { TeamPage } from "@/pages/TeamPage";
import { VaultPage } from "@/pages/VaultPage";
import { WorkspacesPage } from "@/pages/WorkspacesPage";

type Theme = "light" | "dark";

interface NavItem {
  id: AppTab;
  label: string;
  icon: LucideIcon;
}

const NAV_GROUPS: Array<{ id: string; label: string; items: NavItem[] }> = [
  {
    id: "menu",
    label: "Menu",
    items: [
      { id: "overview", label: "Dashboard", icon: LayoutDashboard },
      { id: "my-tasks", label: "Tasks", icon: SquareCheckBig },
      { id: "calendar", label: "Calendar", icon: CalendarDays },
      { id: "projects", label: "Projects", icon: FolderKanban },
      { id: "team", label: "Team", icon: Users },
      { id: "vault", label: "Vault", icon: FolderArchive },
    ],
  },
  {
    id: "general",
    label: "General",
    items: [
      { id: "help", label: "Ask for help", icon: LifeBuoy },
      { id: "settings", label: "Settings", icon: Settings },
      { id: "workspaces", label: "Workspaces", icon: Building2 },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const PHONE_MAIN_IDS: AppTab[] = ["overview", "my-tasks", "calendar"];
const PHONE_MAIN = NAV_ITEMS.filter((n) => PHONE_MAIN_IDS.includes(n.id));

function isAppTab(value: string | null): value is AppTab {
  return value !== null && NAV_ITEMS.some((item) => item.id === value);
}

type AdminTaskContext = { workspaceId: number; taskId: number };

function readAdminTaskContext(): AdminTaskContext | null {
  const params = new URLSearchParams(window.location.search);
  if (params.get("tab") !== "my-tasks") return null;
  const workspaceId = Number(params.get("admin_group"));
  const taskId = Number(params.get("task"));
  return Number.isSafeInteger(workspaceId) && workspaceId > 0
    && Number.isSafeInteger(taskId) && taskId > 0
    ? { workspaceId, taskId }
    : null;
}

function scopeAdminDashboard(
  dashboard: AdminDashboardData,
  workspaceId: number | "all"
): AdminDashboardData {
  if (workspaceId === "all") return dashboard;
  const tasks = dashboard.tasks.filter((task) => task.workspace_id === workspaceId);
  const projects = dashboard.projects.filter((project) => project.workspace_id === workspaceId);
  const members = dashboard.members.filter((member) => member.workspace_id === workspaceId);
  const progressMembers = dashboard.progress.members.filter(
    (member) => member.workspace_id === workspaceId
  );
  const progressProjects = dashboard.progress.projects.filter(
    (project) => project.workspace_id === workspaceId
  );
  const doneTasks = tasks.filter((task) => task.status === "done").length;
  const percentage = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : null;
  return {
    ...dashboard,
    workspace_id: workspaceId,
    workspaces: dashboard.workspaces.filter((workspace) => workspace.id === workspaceId),
    tasks,
    projects,
    members,
    class_schedules: dashboard.class_schedules.filter(
      (schedule) => schedule.workspace_id === workspaceId
    ),
    progress: {
      summary: {
        total_tasks: tasks.length,
        done_tasks: doneTasks,
        open_tasks: tasks.length - doneTasks,
        overdue_tasks: tasks.filter((task) => task.is_overdue).length,
        stale_tasks: tasks.filter((task) => task.is_stale).length,
        late_members: progressMembers.filter((member) => member.overdue > 0).length,
        total_projects: projects.length,
        total_members: members.length,
        percentage,
        label: percentage === null
          ? "No tasks yet"
          : `${doneTasks} / ${tasks.length} (${percentage}%)`,
      },
      members: progressMembers,
      projects: progressProjects,
    },
  };
}

function getNavGroups(isSystemAdmin: boolean) {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.id !== "workspaces" || isSystemAdmin),
  })).filter((group) => group.items.length > 0);
}

const STORAGE = {
  theme: "sks_theme",
  accent: "sks_accent",
  tracker: "sks_focus_tracker",
};

function readStorage<T extends string>(key: string, fallback: T): T {
  try {
    const val = window.localStorage.getItem(key);
    return (val as T) || fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage failures
  }
}

const hms = (s: number) =>
  [s / 3600, (s % 3600) / 60, s % 60]
    .map((v) => String(Math.floor(v)).padStart(2, "0"))
    .join(":");

/* ---------------------------------------------------------------- Sidebar */

function Sidebar({
  view,
  onGo,
  workspaceName,
  isSystemAdmin,
  openCount,
  completionPct,
  overdueCount,
}: {
  view: AppTab;
  onGo: (v: AppTab) => void;
  workspaceName: string;
  isSystemAdmin: boolean;
  openCount: number;
  completionPct: number;
  overdueCount: number;
}) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const [scope, run] = useAnimate<HTMLSpanElement>();
  const refs = useRef<Partial<Record<AppTab, HTMLButtonElement | null>>>({});
  const lastY = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = refs.current[view];
    const rail = scope.current;
    if (!el || !rail) return;
    const y = el.offsetTop + (el.offsetHeight - 40) / 2;
    if (lastY.current === null || reduce) {
      run(rail, { y, opacity: 1 }, { duration: 0 });
      if (lastY.current === null && !reduce) {
        run(rail, { scaleY: [0, 1] }, { duration: 0.45, delay: 0.25, ease: E_OUT });
      }
    } else {
      run(rail, { y }, { duration: 0.4, ease: E_INOUT });
    }
    lastY.current = y;
  }, [view, reduce, run, scope]);

  return (
    <motion.aside
      aria-label={t("Primary")}
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.55, ease: E_OUT }}
      className="fy-scroll hidden h-full w-[228px] flex-none flex-col overflow-y-auto overscroll-contain rounded-[26px] bg-muted pb-[18px] pt-[22px] lg:flex xl:w-[254px]"
    >
      <button
        type="button"
        onClick={() => onGo("overview")}
        className="fy-focus mx-4 flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-1 text-left"
      >
        <FernlyLogo className="h-10 w-10 flex-none text-[var(--fy-mark)]" />
        <span className="min-w-0">
          <span className="block truncate text-[19px] font-semibold leading-tight tracking-[-0.03em]">
            {workspaceName || "SKS Project"}
          </span>
          <span className="block truncate text-[11.5px] text-[var(--fy-faint)]">
          {t("Team CRM & Vault")}
          </span>
        </span>
      </button>

      <div className="relative mt-7">
        <span
          ref={scope}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-[1] h-10 w-[5px] origin-center rounded-r-md bg-[var(--fy-700)] opacity-0"
        />
        {getNavGroups(isSystemAdmin).map((g, gi) => (
          <nav
            key={g.id}
            aria-labelledby={`sks-nav-${g.id}`}
            className={gi ? "mt-5" : ""}
          >
            <p
              id={`sks-nav-${g.id}`}
              className="px-7 pb-2.5 text-xs font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]"
            >
              {t(g.label)}
            </p>
            <ul>
              {g.items.map((n) => {
                const on = n.id === view;
                const Icon = n.icon;
                return (
                  <li key={n.id}>
                    <button
                      ref={(el) => {
                        refs.current[n.id] = el;
                      }}
                      type="button"
                      aria-current={on ? "page" : undefined}
                      onClick={() => onGo(n.id)}
                      className={`fy-focus-in relative flex w-full cursor-pointer items-center gap-3.5 px-7 py-2.5 text-left text-[15.5px] transition-colors duration-200 ${
                        on
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon
                        className={`h-[21px] w-[21px] flex-none transition-colors ${
                          on ? "text-[var(--fy-mark)]" : ""
                        }`}
                        strokeWidth={1.75}
                      />
                      <span className="truncate">{t(n.label)}</span>
                      {n.id === "my-tasks" && openCount > 0 ? (
                        <motion.span
                          key={openCount}
                          initial={{ scale: 0.6 }}
                          animate={{ scale: 1 }}
                          transition={{ type: "spring", bounce: 0, duration: 0.35 }}
                          className="ml-auto rounded-md bg-[var(--fy-950)] px-[7px] py-0.5 text-[10.5px] font-semibold text-[#f0f7f2] tabular-nums"
                        >
                          {openCount}
                        </motion.span>
                      ) : n.id === "team" && overdueCount > 0 ? (
                        <span className="ml-auto rounded-md bg-[var(--fy-rose-bg)] px-[7px] py-0.5 text-[10.5px] font-semibold text-[var(--fy-rose)] tabular-nums">
                          {overdueCount}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        ))}
      </div>

      <div className="fy-swirl mx-[18px] mt-auto rounded-[20px] px-4 pb-4 pt-[18px]">
        <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#eef6f1] text-[#071a10]">
          <Flag className="h-[14px] w-[14px]" strokeWidth={2} />
        </span>
        <p className="mt-3 text-[18px] font-medium leading-[1.18] tracking-[-0.02em]">
          {overdueCount > 0
            ? t("{count} overdue to review", { count: overdueCount })
            : t("Workspace on track")}
        </p>
        <p className="mt-1.5 text-xs text-[#b9d4c3] tabular-nums">
          {openCount} {t("open")} · {completionPct}% {t("shipped")}
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[rgb(238_246_241/0.18)]">
          <motion.div
            className="h-full origin-left rounded-full bg-[#eef6f1]"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: completionPct / 100 }}
            transition={{ duration: 0.8, ease: E_OUT, delay: 0.35 }}
          />
        </div>
        <button
          type="button"
          onClick={() => onGo("my-tasks")}
          className="mt-4 block w-full cursor-pointer rounded-full bg-[var(--fy-800)] p-2.5 text-center text-[13.5px] font-semibold text-inherit transition-colors hover:bg-[var(--fy-700)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_#eef6f1]"
        >
          {t("Open board")}
        </button>
      </div>
    </motion.aside>
  );
}

/* ----------------------------------------------------------- Mobile TabBar */

function TabBar({
  view,
  onGo,
  openCount,
  isSystemAdmin,
}: {
  view: AppTab;
  onGo: (v: AppTab) => void;
  openCount: number;
  isSystemAdmin: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const sheetId = useId();
  const moreOn = !PHONE_MAIN_IDS.includes(view);
  const phoneMore = getNavGroups(isSystemAdmin).map((group) => ({
    ...group,
    items: group.items.filter((item) => !PHONE_MAIN_IDS.includes(item.id)),
  })).filter((group) => group.items.length > 0);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        moreRef.current?.focus();
      }
    };
    const mq = window.matchMedia("(min-width: 1024px)");
    const wide = () => {
      if (mq.matches) setOpen(false);
    };
    document.addEventListener("keydown", key);
    mq.addEventListener("change", wide);
    return () => {
      document.removeEventListener("keydown", key);
      mq.removeEventListener("change", wide);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    moreRef.current?.focus();
  };

  const cell = (on: boolean) =>
    `fy-focus-in relative flex h-14 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-full text-[11.5px] font-semibold leading-none transition-colors ${
      on ? "text-[#f2f8f4]" : "text-muted-foreground hover:text-foreground"
    }`;

  const pill = (
    <motion.span
      layoutId="fy-tab-pill"
      className="fy-primary absolute inset-0 rounded-full"
      transition={{ type: "spring", bounce: 0, duration: 0.35 }}
    />
  );

  return (
    <div className="lg:hidden">
      <AnimatePresence>
        {open ? (
          <motion.button
            key="scrim"
            type="button"
            tabIndex={-1}
            aria-label={t("Close more pages")}
            onClick={close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[39] cursor-default bg-[rgb(13_24_17/0.32)] backdrop-blur-[2px]"
          />
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {open ? (
          <motion.div
            key="sheet"
            ref={sheetRef}
            id={sheetId}
            role="dialog"
            aria-modal="true"
            aria-label={t("More pages")}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98, transition: { duration: 0.14 } }}
            transition={{ type: "spring", bounce: 0, duration: 0.35 }}
            className="fixed inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-[41] mx-auto max-w-[360px] origin-bottom-right rounded-[22px] bg-card p-2.5 shadow-[var(--fy-pop)]"
          >
            <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
              <p className="text-[15px] font-semibold">{t("More")}</p>
              <button
                type="button"
                onClick={close}
                aria-label={t("Close")}
                className="fy-focus grid h-9 w-9 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-[18px] w-[18px]" />
              </button>
            </div>
            {phoneMore.map((g) => (
              <nav key={g.id} aria-label={t(g.label)} className="mt-1">
                <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                  {t(g.label)}
                </p>
                <ul className="grid gap-0.5">
                  {g.items.map((n) => {
                    const on = n.id === view;
                    const Icon = n.icon;
                    return (
                      <li key={n.id}>
                        <button
                          type="button"
                          aria-current={on ? "page" : undefined}
                          onClick={() => {
                            onGo(n.id);
                            close();
                          }}
                          className={`fy-focus-in flex h-12 w-full cursor-pointer items-center gap-3 rounded-[14px] px-3 text-left text-[15px] transition-colors ${
                            on
                              ? "bg-[var(--fy-soft)] font-semibold text-foreground"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          <Icon
                            className={`h-5 w-5 flex-none ${on ? "text-[var(--fy-mark)]" : ""}`}
                            strokeWidth={1.8}
                          />
                          {t(n.label)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <nav
        aria-label={t("Primary")}
        className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid w-full max-w-[360px] grid-cols-4 gap-1 rounded-full bg-card p-1.5 shadow-[0_0_0_1px_var(--border),0_18px_40px_-14px_rgb(19_26_21/0.35)]">
          {PHONE_MAIN.map((n) => {
            const on = n.id === view;
            const Icon = n.icon;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  aria-current={on ? "page" : undefined}
                  onClick={() => onGo(n.id)}
                  className={cell(on)}
                >
                  {on ? pill : null}
                  <span className="relative">
                    <Icon className="h-5 w-5" strokeWidth={1.8} />
                    {n.id === "my-tasks" && openCount > 0 ? (
                      <span className="absolute -right-3.5 -top-1.5 rounded-md bg-[var(--fy-950)] px-1 text-[9.5px] leading-[14px] text-[#f0f7f2] shadow-[0_0_0_2px_var(--card)]">
                        {openCount}
                      </span>
                    ) : null}
                  </span>
                  <span className="relative">{t(n.label)}</span>
                </button>
              </li>
            );
          })}
          <li>
            <button
              ref={moreRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={open ? sheetId : undefined}
              onClick={() => setOpen((o) => !o)}
              className={cell(moreOn)}
            >
              {moreOn ? pill : null}
              <Ellipsis className="relative h-5 w-5" strokeWidth={1.8} />
              <span className="relative">{t("More")}</span>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

/* ----------------------------------------------------- Notifications Tray */

function AlertTray({
  tasks,
  onGo,
  onOpenTask,
  teamTarget,
  onClose,
  bellRef,
}: {
  tasks: TaskItem[];
  onGo: (tab: AppTab) => void;
  onOpenTask: (task: TaskItem) => void;
  teamTarget: AppTab;
  onClose: () => void;
  bellRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement | null>(null);
  const alerts = tasks
    .filter((t) => t.is_overdue || t.is_stale)
    .sort((a, b) => Number(b.is_overdue) - Number(a.is_overdue) || b.days_overdue - a.days_overdue)
    .slice(0, 6);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !bellRef.current?.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        bellRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [onClose, bellRef]);

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-label={t("Alerts")}
      initial={{ opacity: 0, scale: 0.92, y: -8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.14 } }}
      transition={{ type: "spring", bounce: 0, duration: 0.3 }}
      className="fixed inset-x-3 top-[76px] z-50 origin-top-right rounded-[20px] bg-card p-4 shadow-[var(--fy-pop)] sm:absolute sm:inset-x-auto sm:right-[-8px] sm:top-[calc(100%+12px)] sm:w-[360px]"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <p className="font-semibold">{t("Alerts")}</p>
        <button
          type="button"
          onClick={() => {
            onGo(teamTarget);
            onClose();
          }}
          className="fy-focus cursor-pointer rounded-md text-[13px] font-semibold text-[var(--fy-text)] hover:underline hover:underline-offset-[3px]"
        >
          {t(teamTarget === "workspaces" ? "Manage groups" : "View team")}
        </button>
      </div>
      {alerts.length === 0 ? (
        <p className="rounded-[14px] bg-muted px-3 py-5 text-center text-sm text-muted-foreground">
          {t("All clear — no overdue or stale tasks right now.")}
        </p>
      ) : (
        <ul className="grid gap-1.5">
          {alerts.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => onOpenTask(task)}
                className="fy-focus flex w-full cursor-pointer items-start gap-3 rounded-[14px] bg-muted/60 p-2.5 text-left text-[13px] leading-[1.4] transition-colors hover:bg-[var(--fy-soft)]"
              >
                <span
                  className={`mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-full ${
                    task.is_overdue
                      ? "bg-[var(--fy-rose-bg)] text-[var(--fy-rose)]"
                      : "bg-[var(--fy-amber-bg)] text-[var(--fy-amber)]"
                  }`}
                >
                  {task.is_overdue ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Hourglass className="h-4 w-4" />
                  )}
                </span>
                <span className="min-w-0">
                  <b className="block truncate font-semibold text-foreground">
                    {task.title}
                  </b>
                  {task.workspace_name && (
                    <span className="block truncate text-xs font-semibold text-[var(--fy-700)]">
                      {task.workspace_name}
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    {task.is_overdue
                      ? t("Overdue · {count}d late", { count: task.days_overdue })
                      : t("Stale · {count}d idle", { count: task.days_since_update })}{" "}
                    · {task.assignee_name}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}

/* -------------------------------------------------------------------- App */

export function App() {
  const { t, language, setLanguage } = useLanguage();
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    return isAppTab(tab) ? tab : "overview";
  });
  const [notificationDate] = useState(() => {
    const date = new URLSearchParams(window.location.search).get("date");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date
      ? undefined
      : date;
  });
  const [publicPage, setPublicPage] = useState<"landing" | "login" | "setup">(
    () =>
      window.location.pathname === "/login"
        ? "login"
        : window.location.pathname === "/setup"
          ? "setup"
          : "landing"
  );

  // Fernly look & feel preferences persisted locally
  const [theme, setTheme] = useState<Theme>(() =>
    readStorage<Theme>(STORAGE.theme, "light")
  );
  const [accent, setAccent] = useState<string>(() =>
    readStorage(STORAGE.accent, "#1d7347")
  );

  // Focus tracker persisted locally
  const [tracker, setTracker] = useState<{ acc: number; since: number | null }>(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE.tracker);
      if (raw) {
        const parsed = JSON.parse(raw) as { acc: number; since: number | null };
        if (typeof parsed.acc === "number") return parsed;
      }
    } catch {
      // ignore
    }
    return { acc: 0, since: null };
  });
  const [now, setNow] = useState(() => Date.now());

  // Global search
  const [query, setQuery] = useState("");
  const [trayOpen, setTrayOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; msg: string } | null>(null);
  const [vaultProjectFilter, setVaultProjectFilter] = useState<string>("all");

  // CRM backend state
  const [me, setMe] = useState<Member | null>(null);
  const [authMode, setAuthMode] = useState<"access" | "dev" | "password">("access");
  const [devMembers, setDevMembers] = useState<Member[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [classSchedules, setClassSchedules] = useState<ClassSchedule[]>([]);
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [adminDashboardAllData, setAdminDashboardAllData] =
    useState<AdminDashboardData | null>(null);
  const [adminDashboardData, setAdminDashboardData] =
    useState<AdminDashboardData | null>(null);
  const [adminWorkspaceOptions, setAdminWorkspaceOptions] = useState<
    Array<{ id: number; name: string }>
  >([]);
  const [adminHomeWorkspaceId, setAdminHomeWorkspaceId] = useState<number | null>(null);
  const [adminDashboardWorkspaceId, setAdminDashboardWorkspaceId] = useState(() => {
    const context = readAdminTaskContext();
    return context ? String(context.workspaceId) : "all";
  });
  const [adminDashboardLoading, setAdminDashboardLoading] = useState(false);
  const [adminDashboardError, setAdminDashboardError] = useState<string | null>(null);
  const [adminTaskContext, setAdminTaskContext] = useState(readAdminTaskContext);
  const [adminTaskContextLoading, setAdminTaskContextLoading] = useState(
    () => readAdminTaskContext() !== null
  );
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<{
    message: string;
    status: number;
    email?: string;
  } | null>(null);
  const [celebrationMsg, setCelebrationMsg] = useState<string | null>(null);

  const boardRef = useRef<HTMLElement | null>(null);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  const reviewSnapshot = useRef<Map<number, TaskItem["review_status"]>>(new Map());
  const hasReviewSnapshot = useRef(false);
  const pollFailed = useRef(false);
  const classSchedulePollFailed = useRef(false);

  const say = useCallback((msg: string) => setToast({ id: Date.now(), msg }), []);

  useEffect(() => {
    writeStorage(STORAGE.theme, theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    writeStorage(STORAGE.accent, accent);
    document.documentElement.style.setProperty("--fy-a", accent);
  }, [accent]);

  useEffect(() => {
    writeStorage(STORAGE.tracker, JSON.stringify(tracker));
  }, [tracker]);

  useEffect(() => {
    if (tracker.since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [tracker.since]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const elapsed = Math.floor(
    tracker.acc + (tracker.since !== null ? Math.max(0, now - tracker.since) / 1000 : 0)
  );

  const handleTracker = useCallback(
    (action: "toggle" | "stop") => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (action === "toggle") {
        setTracker((s) =>
          s.since !== null
            ? { acc: s.acc + (timestamp - s.since) / 1000, since: null }
            : { acc: s.acc, since: timestamp }
        );
        return;
      }
      say(elapsed > 0
        ? t("Focus session saved: {time}", { time: hms(elapsed) })
        : t("Timer is already at zero"));
      setTracker({ acc: 0, since: null });
    },
    [elapsed, say]
  );

  const loadWorkspace = useCallback(async () => {
    setAuthError(null);
    try {
      const meRes = await api.getMe();
      setMe(meRes.member);
      setAdminHomeWorkspaceId(
        meRes.member.is_system_admin === 1
          ? meRes.system_admin_home_workspace_id ?? meRes.member.workspace_id ?? null
          : null
      );
      if (meRes.member.preferred_language) {
        setLanguage(meRes.member.preferred_language);
      } else {
        void api.updateLanguagePreference(language).catch((error: unknown) => {
          console.error("Could not save the initial language preference", error);
          say(t("Could not save your language preference."));
        });
      }
      setAuthMode(meRes.authMode);
      setWorkspaceName(meRes.workspace_name ?? "");
      setNeedsSetup(false);
      if (meRes.devMembers) {
        setDevMembers(meRes.devMembers);
      }

      const [membersRes, projectsRes, tasksRes, progressRes, classSchedulesRes] = await Promise.all([
        api.getMembers(),
        api.getProjects(),
        api.getTasks(),
        api.getProgress(),
        api.getClassSchedules(),
      ]);

      setMembers(membersRes.members);
      setProjects(projectsRes.projects);
      setTasks(tasksRes.tasks);
      setProgress(progressRes);
      setClassSchedules(classSchedulesRes.schedules);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthError({
          message: err.message,
          status: err.status,
          email: err.email,
        });
        setMe(null);
        const setupRes = await api.getSetupStatus();
        setNeedsSetup(setupRes.needsSetup);
      } else {
        setAuthError({
          message: err instanceof Error ? err.message : t("Failed to load dashboard."),
          status: 500,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [language, say, setLanguage, t]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!me) return;
    if (me.is_system_admin !== 1) {
      setAdminWorkspaceOptions([]);
      setAdminDashboardAllData(null);
      setAdminDashboardData(null);
      setAdminTaskContext(null);
      setAdminTaskContextLoading(false);
      return;
    }

    let cancelled = false;
    setAdminDashboardLoading(true);
    setAdminDashboardError(null);
    void Promise.all([api.getAdminDashboard("all"), api.getAdminWorkspaces()])
      .then(([dashboard, workspacesResult]) => {
        if (cancelled) return;
        setAdminWorkspaceOptions(
          workspacesResult.workspaces
            .filter((workspace) => !workspace.archived_at)
            .map(({ id, name }) => ({ id, name }))
        );
        const context = readAdminTaskContext();
        setAdminTaskContext(context);
        const workspaceId = context ? context.workspaceId : "all";
        setAdminDashboardAllData(dashboard);
        setAdminDashboardWorkspaceId(String(workspaceId));
        setAdminDashboardData(scopeAdminDashboard(dashboard, workspaceId));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error
          ? error.message
          : t("Failed to load dashboard for all groups.");
        setAdminDashboardError(message);
      })
      .finally(() => {
        if (!cancelled) {
          setAdminDashboardLoading(false);
          setAdminTaskContextLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [me?.id, me?.is_system_admin, t]);

  useEffect(() => {
    if (!me) {
      reviewSnapshot.current.clear();
      hasReviewSnapshot.current = false;
      return;
    }

    const next = new Map<number, TaskItem["review_status"]>();
    for (const task of tasks) {
      const previousStatus = reviewSnapshot.current.get(task.id);
      if (
        hasReviewSnapshot.current &&
        task.assignee_ids.includes(me.id) &&
        previousStatus === "pending" &&
        (task.review_status === "approved" || task.review_status === "rejected")
      ) {
        say(task.review_status === "approved"
          ? t('PM approved "{title}".', { title: task.title })
          : t('PM requested changes for "{title}".', { title: task.title }));
      }
      next.set(task.id, task.review_status);
    }
    reviewSnapshot.current = next;
    hasReviewSnapshot.current = true;
  }, [me, say, t, tasks]);

  useEffect(() => {
    if (!me) return;
    const intervalId = window.setInterval(() => {
      void api.getTasks().then((response) => {
        setTasks(response.tasks);
        pollFailed.current = false;
      }).catch((error: unknown) => {
        if (!pollFailed.current) {
          console.error("Task notification polling failed", error);
          say(t("Could not check for task updates."));
        }
        pollFailed.current = true;
      });
    }, 45_000);
    return () => window.clearInterval(intervalId);
  }, [me?.id, say, t]);

  useEffect(() => {
    if (!me) return;
    const intervalId = window.setInterval(() => {
      void api.getClassSchedules().then((response) => {
        setClassSchedules(response.schedules);
        classSchedulePollFailed.current = false;
      }).catch((error: unknown) => {
        if (!classSchedulePollFailed.current) {
          console.error("Class schedule polling failed", error);
          say(t("Could not check for class schedule updates."));
        }
        classSchedulePollFailed.current = true;
      });
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [me?.id, say, t]);

  useEffect(() => {
    if (!me) return;
    const memberId = me.id;

    function checkAttendanceReminders() {
      const current = jakartaDateTime();
      const currentMinute = current.time.split(":").reduce(
        (total, part) => total * 60 + Number(part),
        0
      );
      const yesterday = new Date(`${current.date}T00:00:00.000Z`);
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      const previousDate = yesterday.toISOString().slice(0, 10);

      for (const schedule of classSchedules) {
        const [hour, minute] = schedule.start_time.split(":").map(Number);
        const startsAt = hour * 60 + minute;
        const reminderAt = (startsAt + 30) % (24 * 60);
        if (reminderAt !== currentMinute) continue;

        const occurrenceDate = startsAt + 30 >= 24 * 60 ? previousDate : current.date;
        if (!isClassScheduledOn(schedule, occurrenceDate)) continue;

        const key = `sks_class_reminder_${memberId}_${schedule.id}_${occurrenceDate}`;
        if (readStorage<string>(key, "") === "1") continue;
        writeStorage(key, "1");
        say(t("Class attendance reminder for {matkul}. Remember to check in.", {
          matkul: schedule.matkul,
        }));
      }
    }

    checkAttendanceReminders();
    const intervalId = window.setInterval(checkAttendanceReminders, 30_000);
    return () => window.clearInterval(intervalId);
  }, [classSchedules, me, say, t]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function onServiceWorkerMessage(event: MessageEvent<unknown>) {
      if (!event.data || typeof event.data !== "object") return;
      const data = event.data as {
        type?: unknown;
        title?: unknown;
        body?: unknown;
        tag?: unknown;
      };
      if (data.type !== "push-notification") return;
      if (typeof data.tag === "string") {
        const match = /^class-attendance:(\d+):(\d{4}-\d{2}-\d{2})$/.exec(data.tag);
        if (match && me) {
          const key = `sks_class_reminder_${me.id}_${match[1]}_${match[2]}`;
          if (readStorage<string>(key, "") === "1") return;
          writeStorage(key, "1");
        }
      }
      const title = typeof data.title === "string" ? data.title : "";
      const body = typeof data.body === "string" ? data.body : "";
      say([title, body].filter(Boolean).join(" · "));
    }
    navigator.serviceWorker.addEventListener("message", onServiceWorkerMessage);
    return () =>
      navigator.serviceWorker.removeEventListener("message", onServiceWorkerMessage);
  }, [me, say]);

  useEffect(() => {
    function syncPublicPage() {
      const path = window.location.pathname;
      setPublicPage(
        path === "/login" ? "login" : path === "/setup" ? "setup" : "landing"
      );
    }
    window.addEventListener("popstate", syncPublicPage);
    return () => window.removeEventListener("popstate", syncPublicPage);
  }, []);

  useEffect(() => {
    if (me && window.location.pathname === "/login") {
      window.history.replaceState({}, "", "/");
    }
  }, [me]);

  useEffect(() => {
    if (!me || me.is_system_admin === 1 || activeTab !== "workspaces") return;
    setActiveTab("overview");
    const params = new URLSearchParams(window.location.search);
    params.set("tab", "overview");
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?${params.toString()}${window.location.hash}`
    );
  }, [me, activeTab]);

  function navigatePublicPage(page: "landing" | "login" | "setup") {
    const path = page === "login" ? "/login" : page === "setup" ? "/setup" : "/";
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setPublicPage(page);
  }

  function go(tab: AppTab) {
    setTrayOpen(false);
    setActiveTab(tab);
    const params = new URLSearchParams(window.location.search);
    params.set("tab", tab);
    if (tab !== "my-tasks") {
      params.delete("admin_group");
      params.delete("task");
      setAdminTaskContext(null);
      setAdminTaskContextLoading(false);
    }
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?${params.toString()}${window.location.hash}`
    );
    boardRef.current?.scrollTo({ top: 0 });
    if (window.matchMedia("(max-width: 1023px)").matches) {
      window.scrollTo({ top: 0 });
    }
  }

  function handleDashboardWorkspaceChange(workspaceId: string) {
    setAdminDashboardWorkspaceId(workspaceId);
    setAdminTaskContext(null);
    setAdminTaskContextLoading(false);
    setAdminDashboardError(null);
    if (!adminDashboardAllData) return;
    if (workspaceId === "all") {
      setAdminDashboardData(adminDashboardAllData);
      return;
    }
    const parsedId = Number(workspaceId);
    if (!Number.isSafeInteger(parsedId) || parsedId < 1) {
      setAdminDashboardError(t("Invalid dashboard group."));
      return;
    }
    setAdminDashboardData(scopeAdminDashboard(adminDashboardAllData, parsedId));
  }

  function openAlertTask(task: TaskItem) {
    const workspaceId = task.workspace_id;
    if (
      me?.is_system_admin !== 1 ||
      !workspaceId ||
      !adminDashboardAllData?.workspaces.some((workspace) => workspace.id === workspaceId)
    ) {
      go("my-tasks");
      return;
    }

    setAdminDashboardWorkspaceId(String(workspaceId));
    setAdminDashboardData(scopeAdminDashboard(adminDashboardAllData, workspaceId));
    setAdminTaskContext({ workspaceId, taskId: task.id });
    setAdminTaskContextLoading(false);
    setTrayOpen(false);
    setActiveTab("my-tasks");
    const params = new URLSearchParams(window.location.search);
    params.set("tab", "my-tasks");
    params.set("admin_group", String(workspaceId));
    params.set("task", String(task.id));
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?${params.toString()}${window.location.hash}`
    );
    boardRef.current?.scrollTo({ top: 0 });
  }

  async function handleUpdateTask(
    task: TaskItem,
    payload: {
      status?: TaskStatus;
      proof_url?: string | null;
      matkul?: string | null;
      due_date?: string | null;
    }
  ) {
    const prevMyTotal = tasks.filter((t) => me && t.assignee_ids.includes(me.id)).length;
    const prevMyDone = tasks.filter(
      (t) => me && t.assignee_ids.includes(me.id) && t.status === "done"
    ).length;

    await api.updateTask(task.id, payload);
    const [projectsRes, tasksRes, progressRes] = await Promise.all([
      api.getProjects(),
      api.getTasks(),
      api.getProgress(),
    ]);
    setProjects(projectsRes.projects);
    setTasks(tasksRes.tasks);
    setProgress(progressRes);

    if (payload.status === "done" && me) {
      const nextMyTasks = tasksRes.tasks.filter((t) => t.assignee_ids.includes(me.id));
      const nextMyDone = nextMyTasks.filter((t) => t.status === "done").length;
      const updatedProject = projectsRes.projects.find((p) => p.id === task.project_id);

      if (
        nextMyTasks.length > 0 &&
        nextMyDone === nextMyTasks.length &&
        prevMyDone < prevMyTotal
      ) {
        setCelebrationMsg("100% Complete — all of your tasks are Done!");
      } else if (
        updatedProject &&
        updatedProject.total > 0 &&
        updatedProject.done === updatedProject.total
      ) {
        setCelebrationMsg(`100% Complete — "${updatedProject.name}" is wrapped up!`);
      }
    }
  }

  async function handleDeleteTask(id: number) {
    if (!window.confirm(t("Delete this task?"))) return;
    await api.deleteTask(id);
    await loadWorkspace();
    say(t("Task deleted"));
  }

  async function refreshDashboard() {
    await loadWorkspace();
    if (me?.is_system_admin !== 1) return;
    try {
      const dashboard = await api.getAdminDashboard("all");
      setAdminDashboardAllData(dashboard);
      setAdminDashboardData(scopeAdminDashboard(
        dashboard,
        adminDashboardWorkspaceId === "all" ? "all" : Number(adminDashboardWorkspaceId)
      ));
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : t("Failed to refresh the dashboard.");
      setAdminDashboardError(message);
      say(message);
    }
  }

  async function handleDeleteProject(id: number, name: string) {
    if (
      !window.confirm(
        `Delete project "${name}"? Its tasks will be removed, while Vault files will be preserved as General / Archived.`
      )
    ) {
      return;
    }
    await api.deleteProject(id);
    await loadWorkspace();
    say(`Deleted project "${name}"`);
  }

  function handleSwitchDevMember(email: string) {
    setStoredWorkspaceContext(null);
    setStoredDevEmail(email);
    setLoading(true);
    void loadWorkspace();
  }

  async function handlePublicAuth(action: () => Promise<unknown>) {
    setStoredWorkspaceContext(null);
    await action();
    setActiveTab("overview");
    navigatePublicPage("landing");
    setLoading(true);
    await loadWorkspace();
  }

  async function handleLogout() {
    try {
      await api.logout();
      setStoredDevEmail(null);
      setStoredWorkspaceContext(null);
      setMe(null);
      setProgress(null);
      setClassSchedules([]);
      setAuthError(null);
      setLogoutError(null);
      setActiveTab("overview");
      navigatePublicPage("login");
    } catch (err) {
      setLogoutError(err instanceof Error ? err.message : t("Could not sign out."));
    }
  }

  function handleAdminWorkspaceChange(value: string) {
    const workspaceId = Number(value);
    if (!Number.isSafeInteger(workspaceId) || workspaceId < 1) return;
    setStoredWorkspaceContext(
      workspaceId === adminHomeWorkspaceId ? null : workspaceId
    );
    setLoading(true);
    void loadWorkspace();
  }

  function handleOpenVaultForProject(projectId: number) {
    setVaultProjectFilter(String(projectId));
    go("vault");
  }

  const isAdminTaskContext =
    me?.is_system_admin === 1 && activeTab === "my-tasks" && adminTaskContext !== null;
  const taskContextData = isAdminTaskContext &&
    adminDashboardData?.workspace_id === adminTaskContext?.workspaceId
    ? adminDashboardData
    : null;
  const taskContextWorkspaceName = isAdminTaskContext
    ? adminDashboardAllData?.workspaces.find(
        (workspace) => workspace.id === adminTaskContext?.workspaceId
      )?.name ?? ""
    : "";
  const alertTasks =
    me?.is_system_admin === 1 && adminDashboardAllData
      ? adminDashboardAllData.tasks
      : tasks;
  const rootStyle = { "--fy-a": accent } as CSSProperties;
  const dark = theme === "dark";

  const alertCount = useMemo(
    () => alertTasks.filter((task) => task.is_overdue || task.is_stale).length,
    [alertTasks]
  );

  if (
    loading ||
    adminTaskContextLoading ||
    (me?.is_system_admin === 1 && activeTab === "overview" && adminDashboardLoading && !adminDashboardData)
  ) {
    return <AppSkeleton tab={activeTab} />;
  }

  if (authError || !me || !progress) {
    if (needsSetup) {
      return (
        <SetupPage
          onBack={() => navigatePublicPage("landing")}
          onCreate={(payload) => api.setupWorkspace(payload)}
          onContinue={() => {
            setLoading(true);
            navigatePublicPage("landing");
            void loadWorkspace();
          }}
        />
      );
    }
    if (publicPage === "login") {
      return (
        <LoginPage
          externalError={authError?.status === 401 ? null : authError?.message}
          onBack={() => navigatePublicPage("landing")}
          onLogin={(payload) => handlePublicAuth(() => api.login(payload))}
          onRegister={(payload) =>
            handlePublicAuth(() => api.registerInvite(payload))
          }
          onReset={(payload) => api.resetPassword(payload)}
        />
      );
    }
    return (
      <LandingPage
        onSignIn={() => navigatePublicPage("login")}
      />
    );
  }

  const openCount = progress.summary.open_tasks;
  const overdueCount = progress.summary.overdue_tasks;
  const completionPct = progress.summary.percentage ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`fy-root ${dark ? "fy-dark" : ""} min-h-screen w-full bg-background text-foreground`}
        style={rootStyle}
      >
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-[100rem] gap-[14px] p-2.5 sm:p-[14px] lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden">
          <Sidebar
            view={activeTab}
            onGo={go}
            workspaceName={workspaceName}
            isSystemAdmin={me.is_system_admin === 1}
            openCount={openCount}
            completionPct={completionPct}
            overdueCount={overdueCount}
          />

          <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:gap-[14px] lg:min-h-0">
            <motion.header
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: E_OUT }}
              className="relative z-30 flex items-center gap-2 rounded-[22px] bg-muted p-2.5 sm:gap-3 sm:rounded-[26px] sm:px-4 sm:py-3"
            >
              <button
                type="button"
                onClick={() => go("overview")}
                className="fy-focus grid h-11 w-11 flex-none cursor-pointer place-items-center rounded-full lg:hidden"
                title={workspaceName || "SKS Project"}
              >
                <FernlyLogo className="h-9 w-9 text-[var(--fy-mark)]" />
                <span className="sr-only">{workspaceName || "SKS Project"}</span>
              </button>

              <form
                role="search"
                className="relative min-w-0 flex-1 sm:max-w-[380px]"
                onSubmit={(e) => e.preventDefault()}
              >
                <label htmlFor="sks-global-search" className="sr-only">
                  {t("Search projects, tasks, people, and vault links")}
                </label>
                <Search
                  className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-foreground"
                  aria-hidden="true"
                />
                <input
                  id="sks-global-search"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setQuery("");
                  }}
                  placeholder={
                    activeTab === "my-tasks"
                      ? t("Search tasks")
                      : activeTab === "calendar"
                        ? t("Search deadlines")
                        : activeTab === "vault"
                          ? t("Filter vault links")
                          : activeTab === "team"
                            ? t("Search teammates")
                            : t("Search projects & people")
                  }
                  className="h-11 w-full rounded-full border-0 bg-card pl-11 pr-4 text-[14.5px] text-foreground outline-none placeholder:text-[var(--fy-faint)] focus-visible:shadow-[0_0_0_3px_var(--muted),0_0_0_5px_var(--fy-600)] sm:h-12 sm:pl-12 [&::-webkit-search-cancel-button]:hidden"
                />
              </form>

              <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
                {authMode === "dev" && devMembers.length > 0 && (
                  <div className="hidden items-center gap-1.5 rounded-full bg-card px-2 py-1 shadow-[inset_0_0_0_1px_var(--border)] xl:flex">
                    <span className="pl-1.5 text-[11px] font-semibold text-[var(--fy-amber)]">
                      Dev:
                    </span>
                    <Select value={me.email} onValueChange={handleSwitchDevMember}>
                      <SelectTrigger className="h-7 w-36 border-0 bg-transparent text-xs shadow-none focus:ring-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {devMembers.map((dm) => (
                          <SelectItem key={dm.id} value={dm.email}>
                            {dm.name} ({dm.role.toUpperCase()})
                          </SelectItem>
                        ))}
                        <SelectItem value="outsider@external.com">
                          Outsider (Refused)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <motion.button
                  type="button"
                  whileHover={{ y: -2 }}
                  onClick={() => setTheme(dark ? "light" : "dark")}
                  aria-label={t(dark ? "Switch to light theme" : "Switch to dark theme")}
                  className="fy-focus relative grid h-11 w-11 cursor-pointer place-items-center overflow-hidden rounded-full bg-card sm:h-12 sm:w-12"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={theme}
                      initial={{ y: 8, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -8, opacity: 0 }}
                      transition={{ duration: 0.25, ease: E_OUT }}
                    >
                      {dark ? (
                        <Sun className="h-5 w-5" strokeWidth={1.8} />
                      ) : (
                        <Moon className="h-5 w-5" strokeWidth={1.8} />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </motion.button>

                <div className="sm:relative">
                  <motion.button
                    ref={bellRef}
                    type="button"
                    whileHover={{ y: -2 }}
                    onClick={() => setTrayOpen((o) => !o)}
                    aria-expanded={trayOpen}
                    aria-label={
                      alertCount > 0
                        ? `${t("Alerts")}, ${alertCount} ${t("items")}`
                        : t("Alerts")
                    }
                    className="fy-focus relative grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-card sm:h-12 sm:w-12"
                  >
                    <Bell className="h-5 w-5" strokeWidth={1.8} />
                    {alertCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-[11px] top-[10px] h-2 w-2 rounded-full bg-[var(--fy-rose)] shadow-[0_0_0_2px_var(--card)] sm:right-[13px] sm:top-3"
                      />
                    )}
                  </motion.button>

                  <AnimatePresence>
                    {trayOpen ? (
                      <AlertTray
                        tasks={alertTasks}
                        bellRef={bellRef}
                        onGo={go}
                        onOpenTask={openAlertTask}
                        teamTarget={me.is_system_admin === 1 ? "workspaces" : "team"}
                        onClose={() => setTrayOpen(false)}
                      />
                    ) : null}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  onClick={() => go("settings")}
                  aria-label={t("Account settings for {name}", { name: me.name })}
                  className="fy-focus flex cursor-pointer items-center gap-3 rounded-full py-0.5 pl-0.5 pr-1.5 text-left"
                >
                  <FernlyAvatar name={me.name} tint={tintForId(me.id)} size={42} />
                  <span className="hidden xl:grid">
                    <span className="max-w-[160px] truncate text-[14.5px] font-semibold leading-tight">
                      {me.name}
                    </span>
                    <span className="max-w-[160px] truncate text-[12.5px] text-muted-foreground">
                      @{me.username || me.role} · {me.is_system_admin === 1 ? t("System admin") : me.role === "pm" ? "PM" : t("Member")}
                    </span>
                  </span>
                </button>
              </div>
            </motion.header>

            {me.is_system_admin === 1 && adminWorkspaceOptions.length > 1 && (
              <div className="flex items-center justify-end gap-3 rounded-2xl bg-muted px-4 py-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("Acting as PM in group")}
                </span>
                <Select
                  value={String(me.workspace_id)}
                  onValueChange={handleAdminWorkspaceChange}
                >
                  <SelectTrigger
                    className="h-9 w-[min(58vw,260px)] border-0 bg-card text-sm shadow-none"
                    aria-label={t("Acting as PM in group")}
                  >
                    <SelectValue placeholder={t("Choose group")} />
                  </SelectTrigger>
                  <SelectContent>
                    {adminWorkspaceOptions.map((workspace) => (
                      <SelectItem key={workspace.id} value={String(workspace.id)}>
                        {workspace.name}
                        {workspace.id === adminHomeWorkspaceId
                          ? ` · ${t("Your admin group")}`
                          : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <motion.main
              ref={(el: HTMLElement | null) => {
                boardRef.current = el;
              }}
              layoutScroll
              aria-labelledby={`fy-h-${activeTab}`}
              className="fy-scroll min-w-0 flex-1 rounded-[22px] bg-muted px-3 pb-28 pt-6 sm:rounded-[26px] sm:px-[22px] lg:min-h-0 lg:overflow-y-auto lg:pb-[22px]"
            >
              {logoutError && (
                <p
                  role="alert"
                  className="mb-4 rounded-2xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
                >
                  {logoutError}
                </p>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  variants={viewV}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  className="lg:flex lg:min-h-full lg:flex-col"
                >
                  {activeTab === "overview" && (
                    <OverviewPage
                      me={me}
                      q={query}
                      progress={adminDashboardData?.progress ?? progress}
                      projects={adminDashboardData?.projects ?? projects}
                      members={adminDashboardData?.members ?? members}
                      tasks={adminDashboardData?.tasks ?? tasks}
                      classSchedules={adminDashboardData?.class_schedules ?? classSchedules}
                      dashboardWorkspaceId={adminDashboardWorkspaceId}
                      dashboardWorkspaces={adminDashboardAllData?.workspaces ?? []}
                      onDashboardWorkspaceChange={handleDashboardWorkspaceChange}
                      adminDashboardLoading={adminDashboardLoading}
                      adminDashboardError={adminDashboardError}
                      elapsed={elapsed}
                      running={tracker.since !== null}
                      onTracker={handleTracker}
                      onNavigate={go}
                      onRefresh={refreshDashboard}
                    />
                  )}

                  {activeTab === "my-tasks" && (
                    <MyTasksPage
                      me={me}
                      q={query}
                      tasks={taskContextData?.tasks ?? tasks}
                      projects={taskContextData?.projects ?? projects}
                      members={taskContextData?.members ?? members}
                      focusTaskId={isAdminTaskContext ? adminTaskContext?.taskId : undefined}
                      readOnly={isAdminTaskContext}
                      workspaceLabel={isAdminTaskContext ? taskContextWorkspaceName : undefined}
                      onUpdateTask={handleUpdateTask}
                      onDeleteTask={handleDeleteTask}
                      onRefresh={isAdminTaskContext && taskContextData
                        ? async () => {
                            const dashboard = await api.getAdminDashboard(adminTaskContext.workspaceId);
                            setAdminDashboardData(dashboard);
                            setAdminDashboardAllData((current) => current
                              ? { ...current, workspaces: dashboard.workspaces }
                              : current);
                          }
                        : loadWorkspace}
                      onToast={say}
                    />
                  )}

                  {activeTab === "calendar" && (
                    <CalendarPage
                      q={query}
                      projects={projects}
                      tasks={tasks}
                      members={members}
                      me={me}
                      classSchedules={classSchedules}
                      onRefresh={loadWorkspace}
                      initialDate={notificationDate}
                      onNavigate={go}
                    />
                  )}

                  {activeTab === "projects" && (
                    <ProjectsPage
                      me={me}
                      q={query}
                      projects={projects}
                      members={members}
                      onRefresh={loadWorkspace}
                      onDeleteProject={handleDeleteProject}
                      onOpenVaultForProject={handleOpenVaultForProject}
                    />
                  )}

                  {activeTab === "team" && (
                    <TeamPage
                      me={me}
                      q={query}
                      membersProgress={progress.members}
                      projects={projects}
                      members={members}
                      onRefresh={loadWorkspace}
                    />
                  )}

                  {activeTab === "vault" && (
                    <VaultPage
                      me={me}
                      q={query}
                      projects={projects}
                      initialProjectFilter={vaultProjectFilter}
                      onClearInitialFilter={() => setVaultProjectFilter("all")}
                    />
                  )}

                  {activeTab === "help" && (
                    <HelpPage me={me} members={members} tasks={tasks} />
                  )}

                  {activeTab === "settings" && (
                    <SettingsPage
                      me={me}
                      workspaceName={workspaceName}
                      authMode={authMode}
                      theme={theme}
                      onTheme={setTheme}
                      accent={accent}
                      onAccent={(hex) => {
                        setAccent(hex);
                        say(t("Accent color updated"));
                      }}
                      onLogout={() => void handleLogout()}
                    />
                  )}

                  {activeTab === "workspaces" && me.is_system_admin === 1 && (
                    <WorkspacesPage
                      onWorkspaceOptionsChanged={(workspaces) =>
                        setAdminWorkspaceOptions(
                          workspaces
                            .filter((workspace) => !workspace.archived_at)
                            .map(({ id, name }) => ({ id, name }))
                        )
                      }
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.main>
          </div>
        </div>

        <TabBar
          view={activeTab}
          onGo={go}
          openCount={openCount}
          isSystemAdmin={me.is_system_admin === 1}
        />

        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-[84px] right-3 z-[70] flex justify-end px-1 sm:right-6 lg:bottom-6"
        >
          <AnimatePresence>
            {toast ? (
              <motion.p
                key={toast.id}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, transition: { duration: 0.25, ease: E_IN } }}
                transition={{ type: "spring", bounce: 0, duration: 0.35 }}
                role="status"
                className="max-w-[calc(100vw-2rem)] rounded-2xl bg-[var(--fy-950)] px-[18px] py-3 text-sm font-medium text-[#f1f8f3] shadow-[0_16px_40px_-14px_rgb(13_58_35/0.6)]"
              >
                {toast.msg}
              </motion.p>
            ) : null}
          </AnimatePresence>
        </div>

        <CelebrationOverlay
          message={celebrationMsg}
          onDone={() => setCelebrationMsg(null)}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
