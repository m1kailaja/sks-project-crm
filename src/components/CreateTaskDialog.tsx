import { useState, type FormEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { Member, ProjectSummary } from "@/lib/types";

export function CreateTaskDialog({
  projects,
  members,
  defaultProjectId,
  defaultAssigneeId,
  triggerVariant = "default",
  triggerLabel = "Assign Task",
  trigger,
  onCreated,
}: {
  projects: ProjectSummary[];
  members: Member[];
  defaultProjectId?: number;
  defaultAssigneeId?: number;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerLabel?: string;
  trigger?: ReactNode;
  onCreated: () => Promise<void> | void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [matkul, setMatkul] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState<string>(
    defaultProjectId ? String(defaultProjectId) : projects[0] ? String(projects[0].id) : ""
  );
  const [assigneeIds, setAssigneeIds] = useState<string[]>(() => {
    const initial = defaultAssigneeId ?? members[0]?.id;
    return initial ? [String(initial)] : [];
  });
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("23:59");
  const [proofUrl, setProofUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setProjectId(
        defaultProjectId
          ? String(defaultProjectId)
          : projects[0]
            ? String(projects[0].id)
            : ""
      );
      setMatkul("");
      setDescription("");
      setDueDate("");
      setDueTime("23:59");
      const initial = defaultAssigneeId ?? members[0]?.id;
      setAssigneeIds(initial ? [String(initial)] : []);
      setError(null);
    }
    setOpen(nextOpen);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !projectId || assigneeIds.length === 0) {
      setError(t("Title, project, and at least one assignee are required."));
      return;
    }

    setSubmitting(true);
    try {
      await api.createTask({
        title: title.trim(),
        project_id: Number(projectId),
        assignee_ids: assigneeIds.map(Number),
        matkul: matkul.trim() || null,
        description: description.trim() || null,
        due_date: dueDate ? `${dueDate}T${dueTime}` : null,
        proof_url: proofUrl.trim() || null,
      });
      setTitle("");
      setMatkul("");
      setDescription("");
      setDueDate("");
      setDueTime("23:59");
      setProofUrl("");
      setOpen(false);
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed to assign task."));
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = projects.length === 0 || members.length === 0;
  const selectedProject = projects.find((project) => String(project.id) === projectId);
  const projectCourses = selectedProject?.courses ?? [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant={triggerVariant} size="sm" disabled={disabled}>
            <Plus className="size-4" />
            <span>{t(triggerLabel)}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Assign a task")}</DialogTitle>
          <DialogDescription>
            {t("New tasks start as")} <strong>{t("To do")}</strong> {t("and immediately appear in the assignee's queue.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="task-title">{t("Task title")}</Label>
            <Input
              id="task-title"
              placeholder={t("e.g., Implement vault search filter")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="task-project">{t("Project")}</Label>
              <Select
                value={projectId}
                onValueChange={(value) => {
                  setProjectId(value);
                  setMatkul("");
                }}
              >
                <SelectTrigger id="task-project">
                  <SelectValue placeholder={t("Choose project")} />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}{p.semester ? ` · ${p.semester}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-matkul">
                {t("Course (Matkul)")} <span className="font-normal text-muted-foreground">({t("Optional")})</span>
              </Label>
              {projectCourses.length > 0 ? (
                <Select
                  value={matkul || "none"}
                  onValueChange={(value) => setMatkul(value === "none" ? "" : value)}
                >
                  <SelectTrigger id="task-matkul">
                    <SelectValue placeholder={t("Choose a course (optional)")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("Not linked to a course")}</SelectItem>
                    {projectCourses.map((course) => (
                      <SelectItem key={course} value={course}>{course}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="task-matkul"
                  maxLength={120}
                  placeholder={t("e.g., Management Information Systems")}
                  value={matkul}
                  onChange={(e) => setMatkul(e.target.value)}
                />
              )}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>{t("Assign to")}</Label>
              <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
                {members.map((m) => {
                  const value = String(m.id);
                  return (
                    <label key={m.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={assigneeIds.includes(value)}
                        onChange={(event) => {
                          setAssigneeIds((selected) => event.target.checked
                            ? [...selected, value]
                            : selected.filter((id) => id !== value));
                        }}
                        className="size-4 accent-primary"
                      />
                      <span>{m.name}{m.role === "pm" ? " (PM)" : ""}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-description">
              {t("Short description (optional)")}
            </Label>
            <textarea
              id="task-description"
              rows={2}
              maxLength={280}
              placeholder={t("Add a short note about this task")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="task-due">{t("Due date")} ({t("WIB")})</Label>
              <Input
                id="task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-due-time">{t("Due time")} ({t("WIB")})</Label>
              <Input
                id="task-due-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                disabled={!dueDate}
                required={Boolean(dueDate)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-proof">{t("Proof link (optional)")}</Label>
              <Input
                id="task-proof"
                type="url"
                placeholder="https://..."
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
              />
            </div>
          </div>
          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? t("Assigning...") : t("Assign task")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
