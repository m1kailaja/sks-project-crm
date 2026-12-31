import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { ClassSchedule } from "@/lib/types";
import { jakartaDateTime } from "@/lib/class-schedules";

type EndMode = "date" | "count";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function localDateInputValue(date = new Date()): string {
  return jakartaDateTime(date).date;
}

function defaultStartTime(): string {
  return "09:00";
}

export function ClassScheduleDialog({
  schedules,
  onChanged,
  trigger,
}: {
  schedules: ClassSchedule[];
  onChanged: () => Promise<void>;
  trigger?: ReactNode;
}) {
  const { t } = useLanguage();
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [matkul, setMatkul] = useState("");
  const [weekday, setWeekday] = useState(jakartaDateTime().weekday);
  const [startTime, setStartTime] = useState(defaultStartTime);
  const [startDate, setStartDate] = useState(localDateInputValue);
  const [endMode, setEndMode] = useState<EndMode>("date");
  const [endDate, setEndDate] = useState("");
  const [occurrenceLimit, setOccurrenceLimit] = useState("16");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setMatkul("");
    setWeekday(jakartaDateTime().weekday);
    setStartTime(defaultStartTime());
    setStartDate(localDateInputValue());
    setEndMode("date");
    setEndDate("");
    setOccurrenceLimit("16");
    setError(null);
  }

  function editSchedule(schedule: ClassSchedule) {
    setEditingId(schedule.id);
    setMatkul(schedule.matkul);
    setWeekday(schedule.weekday);
    setStartTime(schedule.start_time);
    setStartDate(schedule.start_date);
    if (schedule.end_date) {
      setEndMode("date");
      setEndDate(schedule.end_date);
    } else {
      setEndMode("count");
      setOccurrenceLimit(String(schedule.occurrence_limit ?? 16));
    }
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const payload = {
        matkul: matkul.trim(),
        weekday,
        start_time: startTime,
        start_date: startDate,
        end_date: endMode === "date" ? endDate : null,
        occurrence_limit: endMode === "count" ? Number(occurrenceLimit) : null,
      };
      if (editingId === null) {
        await api.createClassSchedule(payload);
      } else {
        await api.updateClassSchedule(editingId, payload);
      }
      resetForm();
      await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not save this class schedule."));
    } finally {
      setBusy(false);
    }
  }

  async function deleteSchedule(schedule: ClassSchedule) {
    if (!window.confirm(t('Delete the schedule for "{matkul}"?', { matkul: schedule.matkul }))) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await api.deleteClassSchedule(schedule.id);
      if (editingId === schedule.id) resetForm();
      await onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not delete this class schedule."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="size-4" />
            {t("Add class schedule")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("Class schedules")}</DialogTitle>
          <DialogDescription>
            {t("Set a weekly class time. Members receive an attendance reminder 30 minutes after it starts.")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <h3 className="font-semibold">
            {editingId === null ? t("Add class schedule") : t("Edit class schedule")}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${ids}-matkul`}>{t("Mata kuliah")}</Label>
              <Input
                id={`${ids}-matkul`}
                value={matkul}
                onChange={(event) => setMatkul(event.target.value)}
                maxLength={120}
                required
                placeholder={t("e.g., Basis Data")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-weekday`}>{t("Day of the week")}</Label>
              <select
                id={`${ids}-weekday`}
                value={weekday}
                onChange={(event) => setWeekday(Number(event.target.value))}
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
              >
                {WEEKDAYS.map((day, index) => (
                  <option key={day} value={index}>{t(day)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-time`}>{t("Class starts at (WIB)")}</Label>
              <Input
                id={`${ids}-time`}
                type="time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-start-date`}>{t("Start date")}</Label>
              <Input
                id={`${ids}-start-date`}
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-end-mode`}>{t("Repeat until")}</Label>
              <select
                id={`${ids}-end-mode`}
                value={endMode}
                onChange={(event) => setEndMode(event.target.value as EndMode)}
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
              >
                <option value="date">{t("End date")}</option>
                <option value="count">{t("Number of class meetings")}</option>
              </select>
            </div>
            {endMode === "date" ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor={`${ids}-end-date`}>{t("Last class date")}</Label>
                <Input
                  id={`${ids}-end-date`}
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </div>
            ) : (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor={`${ids}-meeting-limit`}>{t("Number of class meetings")}</Label>
                <Input
                  id={`${ids}-meeting-limit`}
                  type="number"
                  min={1}
                  max={520}
                  value={occurrenceLimit}
                  onChange={(event) => setOccurrenceLimit(event.target.value)}
                  required
                />
              </div>
            )}
          </div>

          {error ? (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            {editingId !== null ? (
              <Button type="button" variant="outline" onClick={resetForm}>
                {t("Cancel")}
              </Button>
            ) : null}
            <Button type="submit" disabled={busy}>
              {busy ? t("Saving...") : editingId === null ? t("Add class schedule") : t("Save changes")}
            </Button>
          </DialogFooter>
        </form>

        <section className="border-t pt-4">
          <h3 className="font-semibold">{t("Saved schedules")}</h3>
          {schedules.length ? (
            <ul className="mt-3 grid gap-2">
              {schedules.map((schedule) => (
                <li
                  key={schedule.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{schedule.matkul}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t(WEEKDAYS[schedule.weekday])} · {schedule.start_time} WIB ·{" "}
                      {schedule.end_date
                        ? t("Until {date}", { date: schedule.end_date })
                        : t("{count} meetings", { count: schedule.occurrence_limit ?? 0 })}
                    </p>
                  </div>
                  <div className="flex flex-none gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => editSchedule(schedule)}
                    >
                      <Pencil className="size-4" />
                      {t("Edit")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void deleteSchedule(schedule)}
                      className="text-[var(--fy-rose)]"
                    >
                      <Trash2 className="size-4" />
                      {t("Delete")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{t("No class schedules yet.")}</p>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
