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
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

export function CreateProjectDialog({
  onCreated,
  triggerVariant = "default",
  triggerLabel = "New Project",
  trigger,
}: {
  onCreated: () => Promise<void> | void;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerLabel?: string;
  trigger?: ReactNode;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [semester, setSemester] = useState("");
  const [coursesInput, setCoursesInput] = useState("");
  const [deadline, setDeadline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(t("Please enter a project name."));
      return;
    }
    setSubmitting(true);
    try {
      const coursesByName = new Map<string, string>();
      for (const course of coursesInput.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)) {
        if (!coursesByName.has(course.toLowerCase())) {
          coursesByName.set(course.toLowerCase(), course);
        }
      }
      const courses = [...coursesByName.values()];
      await api.createProject({
        name: name.trim(),
        semester: semester.trim() || null,
        deadline: deadline || null,
        courses,
      });
      setName("");
      setSemester("");
      setCoursesInput("");
      setDeadline("");
      setOpen(false);
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed to create project."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant={triggerVariant} size="sm">
            <Plus className="size-4" />
            <span>{t(triggerLabel)}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Create a new project")}</DialogTitle>
          <DialogDescription>
            {t("Add a project with its semester and target deadline so tasks and vault links stay grouped.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="project-name">{t("Project name")}</Label>
            <Input
              id="project-name"
              placeholder={t("e.g., Capstone Web App")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-semester">{t("Semester")}</Label>
              <Input
                id="project-semester"
                placeholder={t("e.g., Fall 2026")}
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-deadline">{t("Deadline")}</Label>
              <Input
                id="project-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-courses">{t("Courses (one per line)")}</Label>
            <textarea
              id="project-courses"
              rows={4}
              maxLength={10000}
              placeholder={t("e.g., Web Programming 2")}
              value={coursesInput}
              onChange={(e) => setCoursesInput(e.target.value)}
              className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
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
              {submitting ? t("Creating...") : t("Create project")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
