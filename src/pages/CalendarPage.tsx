import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus } from "lucide-react";
import { ClassScheduleDialog } from "@/components/ClassScheduleDialog";
import {
  E_IN,
  E_OUT,
  FernlyAvatarStack,
  FernlyCard,
  FernlyCardTitle,
  Highlight,
  Magnetic,
  ViewHead,
  cardV,
} from "@/components/fernly/primitives";
import type { ClassSchedule, Member, ProjectSummary, TaskItem } from "@/lib/types";
import { expandClassSchedules, jakartaDateTime } from "@/lib/class-schedules";
import { useLanguage } from "@/lib/i18n";

type EventKind = "deadline" | "task" | "doing" | "done" | "class";

interface CalEntry {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  kind: EventKind;
  time?: string;
  people: Array<{ id: number; name: string }>;
  target: "projects" | "my-tasks" | "calendar";
}

const KIND_LABELS: Record<EventKind, string> = {
  deadline: "Project deadline",
  task: "Task due",
  class: "Class session",
  doing: "In progress",
  done: "Completed",
};

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
const parseIso = (k: string) => new Date(`${k}T12:00:00`);
const addDays = (base: Date, n: number) => {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
};

export function CalendarPage({
  q,
  projects,
  tasks,
  members,
  me,
  classSchedules,
  onRefresh,
  initialDate,
  onNavigate,
}: {
  q: string;
  projects: ProjectSummary[];
  tasks: TaskItem[];
  members: Member[];
  me: Member;
  classSchedules: ClassSchedule[];
  onRefresh: () => Promise<void>;
  initialDate?: string;
  onNavigate: (tab: "projects" | "my-tasks" | "calendar") => void;
}) {
  const { language, t } = useLanguage();
  const locale = language === "id" ? "id-ID" : "en-US";
  const weekStart = 1;
  const fmtMonth = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }),
    [locale]
  );
  const fmtDow = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "long" }),
    [locale]
  );
  const fmtDowShort = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "short" }),
    [locale]
  );
  const fmtDayLong = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", day: "numeric" }),
    [locale]
  );
  const fmtFull = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }),
    [locale]
  );
  const fmtMon = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "short" }),
    [locale]
  );
  const todayIso = useMemo(() => jakartaDateTime().date, []);
  const startingDate = initialDate ?? todayIso;
  const [month, setMonth] = useState(() => {
    const d = parseIso(startingDate);
    return new Date(d.getFullYear(), d.getMonth(), 1, 12);
  });
  const [dir, setDir] = useState(1);
  const [sel, setSel] = useState(startingDate);
  const [focusSel, setFocusSel] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const needle = q.trim().toLowerCase();
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const lead = (monthStart.getDay() - weekStart + 7) % 7;
  const dim = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const total = Math.ceil((lead + dim) / 7) * 7;
  const cells = Array.from(
    { length: total },
    (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - lead + i, 12)
  );
  const mKey = `${month.getFullYear()}-${month.getMonth()}`;
  const visibleStart = iso(cells[0]);
  const visibleEnd = iso(cells[cells.length - 1]);

  const entries = useMemo<CalEntry[]>(() => {
    const list: CalEntry[] = [];
    for (const p of projects) {
      if (!p.deadline) continue;
      list.push({
        id: `p-${p.id}`,
        date: p.deadline.slice(0, 10),
        title: p.name,
        subtitle: p.semester || "Project deadline",
        kind: "deadline",
        people: [],
        target: "projects",
      });
    }
    for (const t of tasks) {
      if (!t.due_date) continue;
      const people = members.filter((m) => t.assignee_ids.includes(m.id));
      list.push({
        id: `t-${t.id}`,
        date: t.due_date.slice(0, 10),
        title: t.title,
        subtitle: t.project_name,
        time: t.due_date.slice(11, 16),
        kind:
          t.status === "done"
            ? "done"
            : t.status === "doing"
              ? "doing"
              : "task",
        people,
        target: "my-tasks",
      });
    }
    for (const occurrence of expandClassSchedules(classSchedules, visibleStart, visibleEnd)) {
      list.push({
        id: `c-${occurrence.id}-${occurrence.occurrence_date}`,
        date: occurrence.occurrence_date,
        title: occurrence.matkul,
        subtitle: "Class session",
        kind: "class",
        time: occurrence.start_time,
        people: [],
        target: "calendar",
      });
    }
    return list.sort((a, b) =>
      a.date.localeCompare(b.date)
      || (a.time ?? "99:99").localeCompare(b.time ?? "99:99")
      || a.title.localeCompare(b.title)
    );
  }, [projects, tasks, members, classSchedules, visibleStart, visibleEnd]);

  const byDay = useMemo(() => {
    const map: Record<string, CalEntry[]> = {};
    for (const e of entries) {
      if (needle && !`${e.title} ${e.subtitle} ${e.time ?? ""}`.toLowerCase().includes(needle)) {
        continue;
      }
      (map[e.date] ??= []).push(e);
    }
    return map;
  }, [entries, needle]);

  const goto = (k: string) => {
    const d = parseIso(k);
    const m = new Date(d.getFullYear(), d.getMonth(), 1, 12);
    if (m.getTime() !== month.getTime()) {
      setDir(m > month ? 1 : -1);
      setMonth(m);
    }
    setSel(k);
  };

  const step = (n: number) => {
    setDir(n);
    const m = new Date(month.getFullYear(), month.getMonth() + n, 1, 12);
    setMonth(m);
    const s = parseIso(sel);
    const day = Math.min(
      s.getDate(),
      new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()
    );
    setSel(iso(new Date(m.getFullYear(), m.getMonth(), day, 12)));
  };

  useEffect(() => {
    if (!focusSel) return;
    const t = window.setTimeout(() => {
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${sel}"]`)?.focus();
      setFocusSel(false);
    }, 30);
    return () => window.clearTimeout(t);
  }, [focusSel, sel, mKey]);

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const n = moves[e.key];
    if (n === undefined) return;
    e.preventDefault();
    goto(iso(addDays(parseIso(sel), n)));
    setFocusSel(true);
  };

  const selDate = parseIso(sel);
  const agenda = byDay[sel] ?? [];
  const upcoming = entries
    .filter(
      (e) =>
        e.date >= todayIso &&
        e.kind !== "done" &&
        (!needle || `${e.title} ${e.subtitle} ${e.time ?? ""}`.toLowerCase().includes(needle))
    )
    .sort((a, b) =>
      a.date.localeCompare(b.date)
      || (a.time ?? "99:99").localeCompare(b.time ?? "99:99")
    )
    .slice(0, 6);

  const dow = Array.from({ length: 7 }, (_, i) =>
    fmtDowShort.format(new Date(2026, 0, 4 + weekStart + i))
  );

  return (
    <>
      <ViewHead
        title={t("Calendar")}
        sub={t("Project deadlines, task due dates, and weekly class schedules.")}
        id="fy-h-calendar"
      >
        {me.role === "pm" ? (
          <ClassScheduleDialog
            schedules={classSchedules}
            onChanged={onRefresh}
            trigger={
              <Magnetic className="fy-primary rounded-full">
                <Plus className="h-5 w-5" />
                {t("Add class schedule")}
              </Magnetic>
            }
          />
        ) : null}
        <Magnetic className="fy-ghost" onClick={() => goto(todayIso)}>
          <CalendarDays className="h-5 w-5" />
          {t("Today")}
        </Magnetic>
      </ViewHead>

      <div className="fy-cal">
        <FernlyCard area="month" className="flex flex-col" label={t("Month")}>
          <div className="flex items-center justify-between gap-3">
            <h2 aria-live="polite" className="text-[22px] font-semibold tracking-[-0.03em]">
              {fmtMonth.format(month)}
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label={t("Previous month")}
                onClick={() => step(-1)}
                className="fy-focus grid h-10 w-10 cursor-pointer place-items-center rounded-full bg-muted transition-colors hover:bg-[var(--fy-soft)]"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label={t("Next month")}
                onClick={() => step(1)}
                className="fy-focus grid h-10 w-10 cursor-pointer place-items-center rounded-full bg-muted transition-colors hover:bg-[var(--fy-soft)]"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div aria-hidden="true" className="mb-2 mt-4 grid grid-cols-7 gap-1 md:gap-1.5">
            {dow.map((d) => (
              <span
                key={d}
                className="text-center text-xs font-semibold uppercase tracking-[0.06em] text-[var(--fy-faint)]"
              >
                {d}
              </span>
            ))}
          </div>

          <div className="flex-1 overflow-hidden rounded-[14px]">
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.div
                key={mKey}
                ref={gridRef}
                custom={dir}
                variants={{
                  enter: (d: number) => ({ x: `${d * 5}%`, opacity: 0 }),
                  center: {
                    x: "0%",
                    opacity: 1,
                    transition: { duration: 0.35, ease: E_OUT },
                  },
                  out: (d: number) => ({
                    x: `${-d * 5}%`,
                    opacity: 0,
                    transition: { duration: 0.16, ease: E_IN },
                  }),
                }}
                initial="enter"
                animate="center"
                exit="out"
                onKeyDown={onKey}
                className="grid h-full auto-rows-[52px] grid-cols-7 gap-1 md:auto-rows-[minmax(84px,1fr)] md:gap-1.5"
              >
                {cells.map((d) => {
                  const k = iso(d);
                  const evts = byDay[k] ?? [];
                  const out = d.getMonth() !== month.getMonth();
                  const isToday = k === todayIso;
                  const on = k === sel;
                  return (
                    <button
                      key={k}
                      type="button"
                      data-date={k}
                      aria-pressed={on}
                      tabIndex={on ? 0 : -1}
                      aria-label={`${fmtFull.format(d)}${isToday ? `, ${t("Today").toLowerCase()}` : ""}, ${
                        evts.length
                          ? `${evts.length} ${t("item(s)")}`
                          : t("nothing due")
                      }`}
                      onClick={() => goto(k)}
                      className={`fy-focus relative flex min-w-0 cursor-pointer flex-col items-center gap-[3px] rounded-[12px] p-1 text-left transition-[background-color,box-shadow] duration-200 md:items-start md:gap-1.5 md:rounded-[14px] md:p-2 ${
                        on
                          ? "bg-card shadow-[inset_0_0_0_2px_var(--fy-600)]"
                          : out
                            ? "bg-transparent hover:bg-[var(--fy-soft)]"
                            : "bg-muted hover:bg-[var(--fy-soft)]"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-semibold md:h-[30px] md:w-[30px] md:text-sm ${
                          isToday
                            ? "bg-[var(--fy-700)] text-[#f2f8f4]"
                            : out
                              ? "text-[var(--fy-faint)] opacity-60"
                              : ""
                        }`}
                      >
                        {d.getDate()}
                      </span>
                      <span aria-hidden="true" className="flex flex-wrap gap-1 md:hidden">
                        {evts.slice(0, 3).map((e) => (
                          <span
                            key={e.id}
                            className={`h-[7px] w-[7px] rounded-full bg-[var(--c)] fy-k-${e.kind}`}
                          />
                        ))}
                      </span>
                      <span aria-hidden="true" className="hidden w-full min-w-0 flex-col gap-1 md:flex">
                        {evts.slice(0, 2).map((e) => (
                          <span
                            key={e.id}
                            className={`fy-evt block max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold fy-k-${e.kind}`}
                          >
                            {e.title}
                          </span>
                        ))}
                        {evts.length > 2 ? (
                          <span className="px-1.5 text-[11px] font-semibold text-muted-foreground">
                            +{evts.length - 2} {t("more")}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>

          <ul className="mt-4 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[13px] text-muted-foreground">
            {(Object.keys(KIND_LABELS) as EventKind[]).map((k) => (
              <li key={k} className="inline-flex items-center gap-[7px]">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full bg-[var(--c)] fy-k-${k}`} />
                {t(KIND_LABELS[k])}
              </li>
            ))}
          </ul>
        </FernlyCard>

        <motion.section
          variants={cardV}
          style={{ gridArea: "agenda" }}
          aria-labelledby="fy-agenda-h"
          className="min-w-0 rounded-[20px] bg-card p-[18px] shadow-[var(--fy-shadow)] sm:p-5"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={sel}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
              transition={{ duration: 0.3, ease: E_OUT }}
            >
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--fy-text)]">
                {fmtDow.format(selDate)}
                {sel === todayIso ? ` · ${t("Today")}` : ""}
              </p>
              <h2 id="fy-agenda-h" className="mt-0.5 text-[28px] font-semibold tracking-[-0.035em]">
                {fmtDayLong.format(selDate)}
              </h2>
              {agenda.length ? (
                <ol className="mt-4 grid gap-2.5">
                  {agenda.map((e, i) => (
                    <motion.li
                      key={e.id}
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.35, ease: E_OUT, delay: 0.04 + i * 0.04 }}
                    >
                      {e.kind === "class" ? (
                        <div className={`fy-agenda flex w-full flex-col gap-1 rounded-[14px] bg-muted p-3 fy-k-${e.kind}`}>
                          <span className="text-[14.5px] font-semibold leading-[1.3]">{e.title}</span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--c)]">
                            <Clock3 className="size-3.5" />
                            {e.time} WIB · {t("Class session")}
                          </span>
                        </div>
                      ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate(e.target)}
                        className={`fy-agenda fy-focus flex w-full cursor-pointer flex-col gap-1 rounded-[14px] bg-muted p-3 text-left transition-colors hover:bg-[var(--fy-soft)] fy-k-${e.kind}`}
                      >
                        <span className="text-[14.5px] font-semibold leading-[1.3]">
                          {e.title}
                        </span>
                        <span className="text-xs font-semibold text-[var(--c)]">
                          {t(KIND_LABELS[e.kind])} ·{" "}
                          <span className="font-medium text-muted-foreground">{t(e.subtitle)}</span>
                        </span>
                        {e.time ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                            <Clock3 className="size-3.5" />
                            {e.time} WIB
                          </span>
                        ) : null}
                        {e.people.length > 0 && (
                          <span className="mt-1.5 block">
                            <FernlyAvatarStack members={e.people} ring="var(--muted)" size={26} />
                          </span>
                        )}
                      </button>
                      )}
                    </motion.li>
                  ))}
                </ol>
              ) : (
                <p className="mt-4 text-[13.5px] text-[var(--fy-faint)]">
                  {t("Nothing due on this day. Enjoy the focus time.")}
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.section>

        <motion.section
          variants={cardV}
          style={{ gridArea: "next" }}
          aria-labelledby="fy-next-h"
          className="min-w-0 rounded-[20px] bg-card p-[18px] shadow-[var(--fy-shadow)] sm:p-5"
        >
          <FernlyCardTitle id="fy-next-h">{t("Coming up")}</FernlyCardTitle>
          <ol className="mt-3 grid gap-1">
            {upcoming.map((e) => {
              const d = parseIso(e.date);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => goto(e.date)}
                    aria-pressed={e.date === sel}
                    className={`fy-focus flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-muted ${
                      e.date === sel ? "bg-muted" : ""
                    }`}
                  >
                    <span className="grid h-[46px] w-[46px] flex-none place-items-center content-center rounded-xl bg-[var(--fy-soft)] leading-none text-[var(--fy-text)]">
                      <b className="text-[17px]">{d.getDate()}</b>
                      <small className="text-[10.5px] font-semibold uppercase">
                        {fmtMon.format(d)}
                      </small>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        <Highlight text={e.title} q={q} />
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t(KIND_LABELS[e.kind])} ·{" "}
                        {e.time ? `${e.time} WIB` : t(e.subtitle)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {upcoming.length === 0 ? (
              <li className="p-2 text-[13.5px] text-[var(--fy-faint)]">
                No upcoming deadlines match your search.
              </li>
            ) : null}
          </ol>
        </motion.section>
      </div>
    </>
  );
}
