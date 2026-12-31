import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
import type { ProjectSummary, VaultFile } from "@/lib/types";

const FILE_TYPES = [
  { value: "Report", label: "Report" },
  { value: "Slides", label: "Slides" },
  { value: "Design", label: "Design" },
  { value: "Repo", label: "Repository" },
  { value: "Folder", label: "Folder" },
  { value: "Other", label: "Other" },
];

export function AddFileDialog({
  projects,
  onCreated,
  trigger,
  initialFile,
}: {
  projects: ProjectSummary[];
  onCreated: () => Promise<void> | void;
  trigger?: ReactNode;
  initialFile?: VaultFile;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(initialFile?.title ?? "");
  const [matkul, setMatkul] = useState(initialFile?.matkul ?? "");
  const [projectId, setProjectId] = useState<string>(
    initialFile?.project_id ? String(initialFile.project_id) : "none"
  );
  const [type, setType] = useState<string>(initialFile?.type ?? "Other");
  const [driveUrl, setDriveUrl] = useState(initialFile?.drive_url ?? "");
  const [repoUrl, setRepoUrl] = useState(initialFile?.repo_url ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(initialFile?.title ?? "");
    setMatkul(initialFile?.matkul ?? "");
    setProjectId(
      initialFile?.project_id ? String(initialFile.project_id) : "none"
    );
    setType(initialFile?.type ?? "Other");
    setDriveUrl(initialFile?.drive_url ?? "");
    setRepoUrl(initialFile?.repo_url ?? "");
    setError(null);
  }, [open, initialFile]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError(t("Task name is required."));
      return;
    }
    if (!driveUrl.trim() && !repoUrl.trim()) {
      setError(t("Enter at least one document or Git repository link."));
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        matkul: matkul.trim() || null,
        project_id: projectId === "none" ? null : Number(projectId),
        type: type || null,
        drive_url: driveUrl.trim() || null,
        repo_url: repoUrl.trim() || null,
      };
      if (initialFile) {
        await api.updateFile(initialFile.id, payload);
      } else {
        await api.createFile(payload);
        setTitle("");
        setMatkul("");
        setProjectId("none");
        setType("Other");
        setDriveUrl("");
        setRepoUrl("");
      }
      setOpen(false);
      await onCreated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Failed to save Vault link.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus className="size-4" />
            <span>{t("Add Vault Link")}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {initialFile ? t("Edit Vault item") : t("Add link to Vault")}
          </DialogTitle>
          <DialogDescription>
            {t("Save assignments and material links so they are easy to find later.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="file-title">{t("Assignment name / title")}</Label>
            <Input
              id="file-title"
              placeholder={t("e.g., PT 1 assignment")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-matkul">{t("Course (Matkul)")}</Label>
            <Input
              id="file-matkul"
              placeholder={t("e.g., Management Information Systems")}
              value={matkul}
              onChange={(e) => setMatkul(e.target.value)}
              maxLength={120}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="file-project">{t("Project")}</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="file-project">
                  <SelectValue placeholder={t("Choose a project (optional)")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("General / Archived")}</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="file-type">{t("Type")}</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger id="file-type">
                  <SelectValue placeholder={t("Choose a type")} />
                </SelectTrigger>
                <SelectContent>
                  {FILE_TYPES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(option.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-drive">{t("Document or material link")}</Label>
            <Input
              id="file-drive"
              type="url"
              placeholder="https://..."
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="file-repo">{t("Git repository link (optional)")}</Label>
            <Input
              id="file-repo"
              type="url"
              placeholder="https://github.com/..."
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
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
              {submitting
                ? t("Saving...")
                : initialFile
                  ? t("Save changes")
                  : t("Save link")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
