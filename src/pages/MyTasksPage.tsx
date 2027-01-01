import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Ellipsis,
  ExternalLink,
  Flag,
  Hourglass,
  Link2,
  Lock,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import {
  E_OUT,
  FernlyAvatarStack,
  FernlySeg,
  Highlight,
  Magnetic,
  ViewHead,
  cardV,
  fileV,
} from "@/components/fernly/primitives";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { Member, ProjectSummary, TaskItem, TaskStatus } from "@/lib/types";
import { formatDeadline, isSafeHttpUrl } from "@/lib/utils";

type FilterKey = "all" | "mine" | "overdue" | "week";

const COLUMNS: Array<{ id: TaskStatus; label: string; dot: string }> = [
  { id: "todo", label: "To do", dot: "var(--fy-hatch)" },
  { id: "doing", label: "In progress", dot: "#e8a317" },
  { id: "done", label: "Done", dot: "var(--fy-600)" },
];

const TAG_PALETTE = [
  "bg-[#e8eefd] text-[#2f55c9] dark:bg-[rgb(157_179_255/0.13)] dark:text-[#9db3ff]",
  "bg-[var(--fy-soft)] text-[var(--fy-text)]",
  "bg-[#f0e9fc] text-[#7a4bc9] dark:bg-[rgb(199_169_255/0.13)] dark:text-[#c7a9ff]",
  "bg-[#fbe9f2] text-[#a6457a] dark:bg-[rgb(243_156_200/0.13)] dark:text-[#f39cc8]",
  "bg-[#fdf3e2] text-[#a5620a] dark:bg-[rgb(240_180_90/0.13)] dark:text-[#f0b45a]",
];

function tagClassForProject(projectId: number): string {
  return TAG_PALETTE[Math.abs(projectId) % TAG_PALETTE.length];
}

function progressForStatus(status: TaskStatus): number {
  if (status === "done") return 1;
  if (status === "doing") return 0.55;
  return 0;
}

function isDueThisWeek(ymd: string | null): boolean {
  if (!ymd) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(`${ymd.slice(0, 10)}T00:00:00`);
  const diffDays = (target.getTime() - now.getTime()) / 86400000;
  return diffDays >= 0 && diffDays <= 7;
}

function canEditTask(task: TaskItem, me: Member): boolean {
  if (me.role === "pm") return true;
  return task.assignee_ids.includes(me.id);
}

function canMoveToStatus(task: TaskItem, next: TaskStatus, me: Member): boolean {
  if (next === task.status) return false;
  if (!canEditTask(task, me)) return false;
  if (next === "done" && me.role !== "pm") return false;
  if (task.status === "done" && next !== "done" && me.role !== "pm") return false;
  return true;
}

interface DragState {
  id: number;
  pointerId: number;
  sx: number;
  sy: number;
  offX: number;
  offY: number;
  w: number;
  active: boolean;
  from: TaskStatus;
}

function KanbanCardBody({
  task,
  members,
  q,
  canEdit,
  menuBtn,
}: {
  task: TaskItem;
  members: Member[];
  q: string;
  canEdit: boolean;
  menuBtn?: React.ReactNode;
}) {
  const { t, language } = useLanguage();
  const assignees = members.filter((m) => task.assignee_ids.includes(m.id));
  const prog = progressForStatus(task.status);

  return (
    <>
      <div className="flex items-center gap-2">
        <span
          className={`max-w-[160px] truncate rounded-full px-2.5 py-[3px] text-[11px] font-semibold ${tagClassForProject(
            task.project_id
          )}`}
        >
          <Highlight text={task.project_name} q={q} />
        </span>
        {task.matkul && (
          <span className="max-w-[160px] truncate rounded-full bg-[var(--fy-soft)] px-2.5 py-[3px] text-[11px] font-semibold text-[var(--fy-text)]">
            <Highlight text={task.matkul} q={q} />
          </span>
        )}

        {task.review_status === "pending" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fy-amber-bg)] px-2 py-[2px] text-[11px] font-semibold text-[var(--fy-amber)]">
            <Clock className="h-3 w-3" />
            {t("Awaiting PM review")}
          </span>
        ) : task.review_status === "rejected" ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fy-rose-bg)] px-2 py-[2px] text-[11px] font-semibold text-[var(--fy-rose)]">
            <XCircle className="h-3 w-3" />
            {t("Changes requested")}
          </span>
        ) : task.is_overdue ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fy-rose-bg)] px-2 py-[2px] text-[11px] font-semibold text-[var(--fy-rose)]">
            <AlertTriangle className="h-3 w-3" />
            {t("Overdue · {count}d late", { count: task.days_overdue })}
          </span>
        ) : task.is_stale ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fy-amber-bg)] px-2 py-[2px] text-[11px] font-semibold text-[var(--fy-amber)]">
            <Hourglass className="h-3 w-3" />
            {t("Stale · {count}d idle", { count: task.days_since_update })}
          </span>
        ) : task.status === "done" ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fy-text)]">
            <Flag className="h-3 w-3" />
            {t("Done")}
          </span>
        ) : null}

        {menuBtn}
      </div>

      <p
        className={`mb-3 mt-2.5 text-[14.5px] font-semibold leading-[1.35] tracking-[-0.01em] ${
          task.status === "done"
            ? "text-muted-foreground line-through decoration-[var(--fy-hatch)]"
            : "text-foreground"
        }`}
      >
        <Highlight text={task.title} q={q} />
      </p>

      {task.description && (
        <p className="mb-3 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {task.description}
        </p>
      )}

      {task.review_status === "rejected" && task.review_comment ? (
        <p className="mb-3 rounded-xl bg-[var(--fy-rose-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--fy-rose)]">
          <span className="font-semibold">{t("PM feedback")}:</span> {task.review_comment}
        </p>
      ) : null}

      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full origin-left rounded-full bg-[var(--fy-600)]"
          initial={false}
          animate={{ scaleX: prog }}
          transition={{ duration: 0.45, ease: E_OUT }}
        />
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span
          className={`inline-flex items-center gap-1 whitespace-nowrap ${
            task.is_overdue ? "font-semibold text-[var(--fy-rose)]" : ""
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          {task.due_date
            ? formatDeadline(task.due_date, language === "id" ? "id-ID" : "en-US")
            : t("No due date")}
        </span>

        {isSafeHttpUrl(task.proof_url) && (
          <a
            href={task.proof_url!}
            target="_blank"
            rel="noreferrer"
            onPointerDown={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 font-semibold text-[var(--fy-text)] hover:underline"
          >
            <ExternalLink className="h-3 w-3" />
            {t("Proof")}
          </a>
        )}

        {!canEdit && (
          <span
            className="inline-flex items-center gap-0.5 text-[11px] text-[var(--fy-faint)]"
            title={t("Only the assignee or a PM can move this task")}
          >
            <Lock className="h-3 w-3" />
          </span>
        )}

        <span className="ml-auto">
          <FernlyAvatarStack
            members={
              assignees.length > 0
                ? assignees
                : [{ id: task.assignee_id, name: task.assignee_name }]
            }
            size={26}
          />
        </span>
      </div>
    </>
  );
}

export function MyTasksPage({
  me,
  q,
  tasks,
  projects,
  members,
  onUpdateTask,
  onDeleteTask,
  onRefresh,
  onToast,
  focusTaskId,
  readOnly = false,
  workspaceLabel,
}: {
  me: Member;
  q: string;
  tasks: TaskItem[];
  projects: ProjectSummary[];
  members: Member[];
  onUpdateTask: (
    task: TaskItem,
    payload: {
      status?: TaskStatus;
      proof_url?: string | null;
      matkul?: string | null;
      due_date?: string | null;
    }
  ) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
  focusTaskId?: number;
  readOnly?: boolean;
  workspaceLabel?: string;
}) {
  const { t } = useLanguage();
  const reduce = useReducedMotion();
  const isPM = me.role === "pm";
  const canManage = isPM && !readOnly;
  const canDeleteTasks = isPM && !readOnly;
  const [filter, setFilter] = useState<FilterKey>("all");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [editingProofId, setEditingProofId] = useState<number | null>(null);
  const [proofDraft, setProofDraft] = useState("");
  const [editingDeadlineId, setEditingDeadlineId] = useState<number | null>(null);
  const [deadlineDateDraft, setDeadlineDateDraft] = useState("");
  const [deadlineTimeDraft, setDeadlineTimeDraft] = useState("23:59");
  const [reviewCommentTaskId, setReviewCommentTaskId] = useState<number | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: number; w: number; dropping: boolean } | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);
  const [optimisticStatus, setOptimisticStatus] = useState<Record<number, TaskStatus>>({});

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);

  const needle = q.trim().toLowerCase();

  const resolvedTasks = tasks.map((t) =>
    optimisticStatus[t.id] ? { ...t, status: optimisticStatus[t.id] } : t
  );

  const shown = resolvedTasks.filter((t) => {
    if (filter === "mine" && !t.assignee_ids.includes(me.id)) return false;
    if (filter === "overdue" && !t.is_overdue) return false;
    if (filter === "week" && (t.status === "done" || !isDueThisWeek(t.due_date))) {
      return false;
    }
    if (needle) {
      const hay = `${t.title} ${t.project_name} ${t.matkul ?? ""} ${t.assignee_names.join(" ")}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  useEffect(() => {
    if (menuId === null) return;
    const away = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuId(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuId(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [menuId]);

  useEffect(() => {
    if (focusTaskId === undefined) return;
    const frame = window.requestAnimationFrame(() => {
      const card = wrapRef.current?.querySelector<HTMLElement>(
        `[data-fy-task="${focusTaskId}"]`
      );
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusTaskId, shown.length]);

  async function commitMove(task: TaskItem, next: TaskStatus) {
    setError(null);
    if (readOnly) return;
    if (!canMoveToStatus(task, next, me)) {
      if (next === "done" && me.role !== "pm") {
        setError(t("Only a PM can mark a task Done. Submit it for review instead."));
      } else if (task.status === "done" && me.role !== "pm") {
        setError(t("Only a PM can reopen a Done task."));
      } else if (!canEditTask(task, me)) {
        setError(t("You can only move your own tasks."));
      }
      return;
    }

    setOptimisticStatus((prev) => ({ ...prev, [task.id]: next }));
    setBusyId(task.id);
    try {
      await onUpdateTask(task, { status: next });
      const label = COLUMNS.find((c) => c.id === next)?.label ?? next;
      onToast(t('Moved "{title}" to {status}', { title: task.title, status: t(label) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not update task status."));
    } finally {
      setOptimisticStatus((prev) => {
        const copy = { ...prev };
        delete copy[task.id];
        return copy;
      });
      setBusyId(null);
    }
  }

  async function handleSaveProof(task: TaskItem) {
    if (readOnly) return;
    setError(null);
    setBusyId(task.id);
    try {
      await onUpdateTask(task, { proof_url: proofDraft.trim() || null });
      setEditingProofId(null);
      setProofDraft("");
      onToast(t("Proof link updated"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save proof link."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveDeadline(task: TaskItem) {
    if (readOnly || !canManage) return;
    setError(null);
    setBusyId(task.id);
    try {
      await onUpdateTask(task, {
        due_date: deadlineDateDraft ? `${deadlineDateDraft}T${deadlineTimeDraft}` : null,
      });
      setEditingDeadlineId(null);
      onToast(t("Deadline updated"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save deadline."));
    } finally {
      setBusyId(null);
    }
  }

  async function submitForReview(task: TaskItem) {
    if (readOnly) return;
    setError(null);
    setBusyId(task.id);
    try {
      await api.submitTaskForReview(task.id);
      await onRefresh();
      onToast(t("Task submitted for review"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not submit task for review."));
    } finally {
      setBusyId(null);
    }
  }

  async function resolveReview(
    task: TaskItem,
    action: "approve" | "request_changes",
    comment?: string
  ) {
    if (readOnly) return;
    setError(null);
    if (action === "request_changes" && !comment?.trim()) {
      setError(t("A comment is required when requesting changes."));
      return;
    }
    setBusyId(task.id);
    try {
      await api.reviewTask(task.id, action, comment?.trim());
      await onRefresh();
      onToast(t(action === "approve" ? "Task approved" : "Task sent back for changes"));
      setReviewCommentTaskId(null);
      setReviewComment("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not review this task."));
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const wrap = wrapRef.current;
      if (!d || !wrap || e.pointerId !== d.pointerId) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
        d.active = true;
        setMenuId(null);
        setDrag({ id: d.id, w: d.w, dropping: false });
      }
      const wr = wrap.getBoundingClientRect();
      gx.set(e.clientX - wr.left - d.offX);
      gy.set(e.clientY - wr.top - d.offY);
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const col = under?.closest<HTMLElement>("[data-fy-col]");
      setOverCol(col ? (col.dataset.fyCol as TaskStatus) : null);
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      dragRef.current = null;
      if (!d.active) return;

      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const col = under?.closest<HTMLElement>("[data-fy-col]");
      const targetCol = col ? (col.dataset.fyCol as TaskStatus) : null;
      setOverCol(null);

      const task = tasksRef.current.find((t) => t.id === d.id);
      const finish = () => {
        setDrag(null);
        if (task && targetCol && targetCol !== d.from && e.type !== "pointercancel") {
          void commitMove(task, targetCol);
        }
      };

      const wrap = wrapRef.current;
      const cardEl = wrap?.querySelector<HTMLElement>(`[data-fy-task="${d.id}"]`);
      if (!wrap || !cardEl || reduce || targetCol) {
        finish();
        return;
      }
      setDrag((s) => (s ? { ...s, dropping: true } : s));
      const wr = wrap.getBoundingClientRect();
      const r = cardEl.getBoundingClientRect();
      Promise.all([
        animate(gx, r.left - wr.left, { duration: 0.25, ease: E_OUT }),
        animate(gy, r.top - wr.top, { duration: 0.25, ease: E_OUT }),
      ]).then(finish);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gx, gy, reduce, me]);

  function startDrag(e: ReactPointerEvent<HTMLElement>, task: TaskItem) {
    if (readOnly) return;
    if (e.pointerType === "touch" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button,a,input,[role=menu]")) return;
    if (!canEditTask(task, me)) return;
    if (task.status === "done" && me.role !== "pm") return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = e.currentTarget.getBoundingClientRect();
    const wr = wrap.getBoundingClientRect();
    gx.set(r.left - wr.left);
    gy.set(r.top - wr.top);
    dragRef.current = {
      id: task.id,
      pointerId: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      offX: e.clientX - r.left,
      offY: e.clientY - r.top,
      w: r.width,
      active: false,
      from: task.status,
    };
  }

  const ghost = drag ? resolvedTasks.find((t) => t.id === drag.id) : undefined;

  return (
    <>
      <ViewHead
        title={t("Tasks")}
        sub={
          workspaceLabel
            ? t("Tasks from {group}", { group: workspaceLabel })
            : isPM
            ? t("Manage task stages, review submitted work, and reopen completed tasks.")
            : t("Move your tasks through the board, then request PM review to finish. Add proof links if needed.")
        }
        id="fy-h-my-tasks"
      >
        {isPM && !readOnly && (
          <CreateTaskDialog
            projects={projects}
            members={members}
            onCreated={onRefresh}
            trigger={
              <Magnetic className="fy-primary" disabled={projects.length === 0}>
                <Plus className="h-5 w-5" />
                {t("New Task")}
              </Magnetic>
            }
          />
        )}
      </ViewHead>

      {workspaceLabel && (
        <p role="status" className="mb-4 rounded-xl bg-[var(--fy-soft)] px-4 py-3 text-sm text-foreground">
          {t("Alert source")}: <strong>{workspaceLabel}</strong>
          {readOnly ? ` · ${t("Read-only view")}` : ""}
        </p>
      )}

      <motion.div
        variants={fileV}
        className="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3"
      >
        <FernlySeg<FilterKey>
          id="sks-task-filter"
          label={t("Filter tasks")}
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: t("All") },
            { id: "mine", label: t("My tasks") },
            { id: "overdue", label: t("Overdue") },
            { id: "week", label: t("Due this week") },
          ]}
        />
        <p className="px-1 text-sm text-muted-foreground">
          <b className="font-semibold text-foreground tabular-nums">{shown.length}</b>{" "}
          {t("{count} tasks shown", { count: shown.length })}
        </p>
      </motion.div>

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
        >
          {error}
        </p>
      )}

      <div ref={wrapRef} className="relative">
        <motion.div layoutScroll className="fy-kanban-3 fy-scroll">
          {COLUMNS.map((col) => {
            const list = shown.filter((t) => t.status === col.id);
            const isOver = overCol === col.id;
            return (
              <motion.section
                key={col.id}
                variants={cardV}
                data-fy-col={col.id}
                aria-label={`${t(col.label)}, ${t("{count} tasks", { count: list.length })}`}
                className={`flex min-h-[420px] min-w-0 flex-col rounded-[20px] p-3.5 transition-[background-color,box-shadow] duration-200 ${
                  isOver
                    ? "bg-[var(--fy-soft)] shadow-[inset_0_0_0_2px_var(--fy-400)]"
                    : "bg-[color-mix(in_srgb,var(--card)_55%,transparent)] shadow-[inset_0_0_0_1px_var(--border)]"
                }`}
              >
                <div className="flex items-center gap-2.5 px-1 pb-3 pt-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.dot }} />
                  <h2 className="text-[15px] font-semibold">{t(col.label)}</h2>
                  <span className="ml-auto min-w-7 rounded-full bg-card px-2 py-0.5 text-center text-[12.5px] font-semibold shadow-[inset_0_0_0_1px_var(--border)] tabular-nums">
                    {list.length}
                  </span>
                </div>

                <div className="grid min-h-[60px] min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3">
                  {list.map((task) => {
                    const editable = canEditTask(task, me);
                    const draggable = !readOnly && editable && (task.status !== "done" || isPM);
                    const isPlaceholder = drag?.id === task.id;
                    const menuOpen = menuId === task.id;
                    const isEditingProof = editingProofId === task.id;
                    const isEditingDeadline = editingDeadlineId === task.id;

                    return (
                      <motion.article
                        key={task.id}
                        layout
                        data-fy-task={task.id}
                        onPointerDown={(e) => startDrag(e, task)}
                        className={`relative select-none rounded-2xl ${
                          menuOpen ? "z-20" : "z-0"
                        } ${
                          isPlaceholder
                            ? "bg-transparent shadow-[inset_0_0_0_1.5px_var(--fy-400)]"
                            : draggable
                              ? "cursor-grab bg-card shadow-[var(--fy-shadow)] active:cursor-grabbing"
                              : "bg-card shadow-[var(--fy-shadow)]"
                        } ${focusTaskId === task.id ? "ring-2 ring-[var(--fy-600)] ring-offset-2" : ""}`}
                      >
                        {isPlaceholder ? (
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 rounded-2xl bg-[var(--fy-soft)] opacity-60"
                          />
                        ) : null}

                        <div
                          className={`px-3.5 pb-3 pt-3.5 ${
                            isPlaceholder ? "invisible" : ""
                          } ${busyId === task.id ? "opacity-70" : ""}`}
                        >
                          <KanbanCardBody
                            task={task}
                            members={members}
                            q={q}
                            canEdit={editable && !readOnly}
                            menuBtn={
                              editable || canManage ? (
                                <button
                                  type="button"
                                  aria-label={t("Actions for {title}", { title: task.title })}
                                  aria-haspopup="menu"
                                  aria-expanded={menuOpen}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuId(menuOpen ? null : task.id);
                                  }}
                                  className="fy-focus ml-auto grid h-[30px] w-[30px] flex-none cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <Ellipsis className="h-[18px] w-[18px]" />
                                </button>
                              ) : (
                                <span className="ml-auto" />
                              )
                            }
                          />

                          {editable && !readOnly && !isPM && task.status !== "done" && task.review_status !== "pending" && (
                            <div className="mt-3 border-t pt-3">
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void submitForReview(task)}
                                className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--fy-600)]/30 bg-[var(--fy-soft)] px-3 text-xs font-semibold text-[var(--fy-text)] hover:border-[var(--fy-600)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Send className="size-3.5" />
                                {t("Request PM review")}
                              </button>
                            </div>
                          )}
                          {canManage && task.review_status === "pending" && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void resolveReview(task, "approve")}
                                className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-700/25 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-300/25 dark:bg-emerald-950/40 dark:text-emerald-200"
                              >
                                <CheckCircle2 className="size-3.5" />
                                {t("Approve completion")}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => {
                                  setReviewCommentTaskId(
                                    reviewCommentTaskId === task.id ? null : task.id
                                  );
                                  setReviewComment("");
                                  setError(null);
                                }}
                                className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/35 bg-[var(--fy-rose-bg)] px-3 text-xs font-semibold text-[var(--fy-rose)] hover:border-[var(--fy-rose)] disabled:opacity-50"
                              >
                                <XCircle className="size-3.5" />
                                {t("Request changes")}
                              </button>
                            </div>
                          )}

                          {canManage && task.review_status === "pending" && reviewCommentTaskId === task.id ? (
                            <form
                              className="mt-2 space-y-2 border-t pt-3"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void resolveReview(task, "request_changes", reviewComment);
                              }}
                            >
                              <label className="sr-only" htmlFor={`review-comment-${task.id}`}>
                                {t("Explain what must be changed")}
                              </label>
                              <textarea
                                id={`review-comment-${task.id}`}
                                required
                                maxLength={1000}
                                value={reviewComment}
                                onChange={(event) => setReviewComment(event.target.value)}
                                placeholder={t("Explain what must be changed")}
                                className="fy-focus min-h-20 w-full resize-y rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="submit"
                                  disabled={busyId === task.id || !reviewComment.trim()}
                                  className="fy-primary h-8 cursor-pointer rounded-full px-3 text-xs font-medium disabled:opacity-50"
                                >
                                  {t("Send feedback")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewCommentTaskId(null);
                                    setReviewComment("");
                                  }}
                                  className="fy-ghost h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                                >
                                  {t("Cancel")}
                                </button>
                              </div>
                            </form>
                          ) : null}

                          {isEditingProof && (
                            <form
                              className="mt-3 space-y-2 border-t pt-3"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void handleSaveProof(task);
                              }}
                            >
                              <Input
                                type="url"
                                value={proofDraft}
                                onChange={(e) => setProofDraft(e.target.value)}
                                placeholder={t("https://github.com/... or Drive link")}
                                className="h-9 rounded-xl text-xs"
                                autoFocus
                              />
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  disabled={busyId === task.id}
                                  className="fy-primary h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                                >
                                  {t("Save")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingProofId(null)}
                                  className="fy-ghost h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                                >
                                  {t("Cancel")}
                                </button>
                              </div>
                            </form>
                          )}

                          {isEditingDeadline && (
                            <form
                              className="mt-3 space-y-2 border-t pt-3"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void handleSaveDeadline(task);
                              }}
                            >
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1 text-xs text-muted-foreground">
                                  {t("Due date")} ({t("WIB")})
                                  <Input
                                    type="date"
                                    value={deadlineDateDraft}
                                    onChange={(event) => setDeadlineDateDraft(event.target.value)}
                                    className="h-9 rounded-xl text-xs"
                                  />
                                </label>
                                <label className="space-y-1 text-xs text-muted-foreground">
                                  {t("Due time")} ({t("WIB")})
                                  <Input
                                    type="time"
                                    value={deadlineTimeDraft}
                                    onChange={(event) => setDeadlineTimeDraft(event.target.value)}
                                    disabled={!deadlineDateDraft}
                                    required={Boolean(deadlineDateDraft)}
                                    className="h-9 rounded-xl text-xs"
                                  />
                                </label>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="submit"
                                  disabled={busyId === task.id}
                                  className="fy-primary h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                                >
                                  {t("Save deadline")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDeadlineId(null)}
                                  className="fy-ghost h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                                >
                                  {t("Cancel")}
                                </button>
                              </div>
                            </form>
                          )}

                          {canDeleteTasks && task.status === "todo" && task.is_overdue && (
                            <button
                              type="button"
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={(event) => {
                                event.stopPropagation();
                                void onDeleteTask(task.id);
                              }}
                              className="fy-focus mt-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/35 px-3 text-xs font-semibold text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)]"
                            >
                              <Trash2 className="size-3.5" />
                              {t("Delete overdue task")}
                            </button>
                          )}
                        </div>

                        <AnimatePresence>
                          {menuOpen ? (
                            <motion.div
                              ref={menuRef}
                              role="menu"
                              aria-label={t("Task actions")}
                              initial={{ opacity: 0, scale: 0.92, y: -6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
                              transition={{ type: "spring", bounce: 0, duration: 0.3 }}
                              className="absolute right-2 top-11 z-30 min-w-[196px] origin-top-right rounded-[14px] bg-card p-1.5 shadow-[var(--fy-pop)]"
                            >
                              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                                {t("Move to")}
                              </p>
                              {COLUMNS.filter((target) => canManage || target.id !== "done").map((target) => {
                                const isCurrent = target.id === task.status;
                                const allowed = canMoveToStatus(task, target.id, me);
                                return (
                                  <button
                                    key={target.id}
                                    type="button"
                                    role="menuitem"
                                    disabled={!allowed}
                                    onClick={() => {
                                      setMenuId(null);
                                      void commitMove(task, target.id);
                                    }}
                                    onKeyDown={(e: ReactKeyboardEvent<HTMLButtonElement>) => {
                                      if (e.key === "Escape") setMenuId(null);
                                    }}
                                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-sm outline-none ${
                                      isCurrent || !allowed
                                        ? "cursor-default text-[var(--fy-faint)] opacity-70"
                                        : "hover:bg-[var(--fy-soft)]"
                                    }`}
                                  >
                                    <span
                                      className="h-2.5 w-2.5 flex-none rounded-full"
                                      style={{ background: target.dot }}
                                    />
                                    <span>{t(target.label)}</span>
                                    {isCurrent && (
                                      <span className="ml-auto text-xs">{t("Current")}</span>
                                    )}
                                  </button>
                                );
                              })}

                              <div className="my-1 border-t" />

                              {canManage && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuId(null);
                                    setEditingDeadlineId(task.id);
                                    setDeadlineDateDraft(task.due_date?.slice(0, 10) ?? "");
                                    setDeadlineTimeDraft(task.due_date?.slice(11, 16) || "23:59");
                                  }}
                                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-sm hover:bg-[var(--fy-soft)]"
                                >
                                  <Clock className="h-4 w-4 text-muted-foreground" />
                                  <span>{t("Edit deadline")}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuId(null);
                                  setEditingProofId(task.id);
                                  setProofDraft(task.proof_url ?? "");
                                }}
                                className="flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-sm hover:bg-[var(--fy-soft)]"
                              >
                                <Link2 className="h-4 w-4 text-muted-foreground" />
                                <span>{task.proof_url ? t("Edit proof link") : t("Add proof link")}</span>
                              </button>

                              {canDeleteTasks && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuId(null);
                                    void onDeleteTask(task.id);
                                  }}
                                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-sm text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)]"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  <span>{t("Delete task")}</span>
                                </button>
                              )}
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </motion.article>
                    );
                  })}

                  {list.length === 0 ? (
                    <p className="rounded-[14px] px-2.5 py-6 text-center text-[13px] text-[var(--fy-faint)] shadow-[inset_0_0_0_1.5px_var(--border)]">
                      {q || filter !== "all" ? t("No matching tasks") : t("Drop a card here")}
                    </p>
                  ) : null}
                </div>
              </motion.section>
            );
          })}
        </motion.div>

        {drag && ghost ? (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-40 rounded-2xl bg-card px-3.5 pb-3 pt-3.5 shadow-[0_24px_50px_-16px_rgb(19_26_21/0.4)]"
            style={{ x: gx, y: gy, width: drag.w }}
            initial={{ scale: 1 }}
            animate={{ scale: drag.dropping ? 1 : 1.03 }}
            transition={{ duration: 0.2, ease: E_OUT }}
          >
            <KanbanCardBody
              task={ghost}
              members={members}
              q=""
              canEdit
              menuBtn={<span className="ml-auto h-[30px] w-[30px]" />}
            />
          </motion.div>
        ) : null}
      </div>
    </>
  );
}
