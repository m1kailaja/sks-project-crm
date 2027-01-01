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
  isSystemAdmin = false,
  adminWorkspaces = [],
  defaultWorkspaceId,
  lockWorkspace = false,
}: {
  projects: Array<Pick<ProjectSummary, "id" | "name" | "semester" | "courses">>;
  onCreated: () => Promise<void> | void;
  trigger?: ReactNode;
  initialFile?: VaultFile;
  isSystemAdmin?: boolean;
  adminWorkspaces?: Array<{
    id: number;
    name: string;
    archived_at: string | null;
    has_system_admin: number;
  }>;
  defaultWorkspaceId?: number;
  lockWorkspace?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(initialFile?.title ?? "");
  const [matkul, setMatkul] = useState(initialFile?.matkul ?? "");
  const [projectId, setProjectId] = useState<string>(
    initialFile?.project_id ? String(initialFile.project_id) : "none"
  );
  const [workspaceId, setWorkspaceId] = useState<string>(
    initialFile?.workspace_id
      ? String(initialFile.workspace_id)
      : defaultWorkspaceId
        ? String(defaultWorkspaceId)
        : "none"
  );
  const [adminProjects, setAdminProjects] = useState<
    Array<Pick<ProjectSummary, "id" | "name" | "semester" | "courses">>
  >([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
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
    setWorkspaceId(
      initialFile?.workspace_id
        ? String(initialFile.workspace_id)
        : defaultWorkspaceId
          ? String(defaultWorkspaceId)
          : "none"
    );
    setType(initialFile?.type ?? "Other");
    setDriveUrl(initialFile?.drive_url ?? "");
    setRepoUrl(initialFile?.repo_url ?? "");
    setError(null);
  }, [open, initialFile, defaultWorkspaceId]);

  useEffect(() => {
    if (!open || !isSystemAdmin || workspaceId === "none") {
      setAdminProjects([]);
      setLoadingProjects(false);
      return;
    }
    let cancelled = false;
    setAdminProjects([]);
    setLoadingProjects(true);
    void api.getAdminWorkspaceProjects(Number(workspaceId))
      .then((result) => {
        if (!cancelled) setAdminProjects(result.projects);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Could not load group projects.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProjects(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, isSystemAdmin, workspaceId]);

  const projectOptions = isSystemAdmin ? adminProjects : projects;
  const selectedProject = projectOptions.find((project) => String(project.id) === projectId);
  const projectCourses = selectedProject?.courses ?? [];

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
        ...(isSystemAdmin && !initialFile && workspaceId !== "none"
          ? { workspace_id: Number(workspaceId) }
          : {}),
      };
      if (isSystemAdmin && workspaceId === "none") {
        setError(t("Choose a group for this Vault link."));
        return;
      }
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
          {isSystemAdmin && (
            <div className="space-y-1.5">
              <Label htmlFor="file-workspace">{t("Group")}</Label>
              <Select
                value={workspaceId}
                onValueChange={(value) => {
                  setWorkspaceId(value);
                  setProjectId("none");
                  setMatkul("");
                }}
                disabled={Boolean(initialFile) || lockWorkspace}
              >
                <SelectTrigger id="file-workspace">
                  <SelectValue placeholder={t("Choose a group")} />
                </SelectTrigger>
                <SelectContent>
                  {!initialFile && (
                    <SelectItem value="none">{t("Choose a group")}</SelectItem>
                  )}
                  {adminWorkspaces.map((workspace) => (
                    <SelectItem key={workspace.id} value={String(workspace.id)}>
                      {workspace.name}
                      {workspace.has_system_admin === 1 ? ` · ${t("Miki's admin group")}` : ""}
                      {workspace.archived_at ? ` (${t("Archived")})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="file-project">{t("Project")}</Label>
              <Select
                value={projectId}
                onValueChange={(value) => {
                  setProjectId(value);
                  setMatkul("");
                }}
              >
                <SelectTrigger id="file-project">
                  <SelectValue placeholder={t("Choose a project (optional)")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("General / Archived")}</SelectItem>
                  {projectOptions.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}{p.semester ? ` · ${p.semester}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="file-matkul">{t("Course (Matkul)")}</Label>
              {projectCourses.length > 0 ? (
                <Select
                  value={matkul || "none"}
                  onValueChange={(value) => setMatkul(value === "none" ? "" : value)}
                >
                  <SelectTrigger id="file-matkul">
                    <SelectValue placeholder={t("Choose a course (optional)")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("Not linked to a course")}</SelectItem>
                    {matkul && !projectCourses.includes(matkul) && (
                      <SelectItem value={matkul}>{matkul}</SelectItem>
                    )}
                    {projectCourses.map((course) => (
                      <SelectItem key={course} value={course}>{course}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="file-matkul"
                  placeholder={t("e.g., Management Information Systems")}
                  value={matkul}
                  onChange={(e) => setMatkul(e.target.value)}
                  maxLength={120}
                />
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            <Button
              type="submit"
              disabled={
                submitting ||
                loadingProjects ||
                (isSystemAdmin && !initialFile && workspaceId === "none")
              }
            >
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
