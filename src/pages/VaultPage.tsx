import { useEffect, useState } from "react";
import {
  ExternalLink,
  FolderArchive,
  GitBranch,
  HardDrive,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { AddFileDialog } from "@/components/AddFileDialog";
import {
  FernlyCard,
  Highlight,
  Magnetic,
  ViewHead,
  fileV,
} from "@/components/fernly/primitives";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { Member, ProjectSummary, VaultFile } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  Report: "Report",
  Slides: "Slides",
  Design: "Design",
  Repo: "Repository",
  Folder: "Folder",
  Other: "Other",
};

const MATKUL_COLORS: Record<string, string> = {
  "bahasa indonesia":
    "border-sky-400 bg-sky-200 text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100",
  "character building":
    "border-rose-400 bg-rose-200 text-rose-950 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-100",
  "web programming 2":
    "border-blue-400 bg-blue-200 text-blue-950 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-100",
  "sistem informasi manajemen (sim)":
    "border-emerald-400 bg-emerald-200 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100",
  "statistika & probabilitas":
    "border-violet-400 bg-violet-200 text-violet-950 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-100",
  "metodologi penelitian":
    "border-amber-400 bg-amber-200 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
  "keamanan basisdata":
    "border-orange-400 bg-orange-200 text-orange-950 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-100",
  "fundamental data analysis (fda)":
    "border-cyan-400 bg-cyan-200 text-cyan-950 dark:border-cyan-700 dark:bg-cyan-950 dark:text-cyan-100",
};

function matkulNames(matkul: string | null): string[] {
  if (!matkul) return [];
  return matkul
    .split(" + ")
    .map((matkul) => matkul.trim())
    .filter(Boolean);
}

export function VaultPage({
  me,
  q: globalQuery,
  projects,
  initialProjectFilter = "all",
  onClearInitialFilter,
}: {
  me: Member;
  q: string;
  projects: ProjectSummary[];
  initialProjectFilter?: string;
  onClearInitialFilter?: () => void;
}) {
  const { t } = useLanguage();
  const isSystemAdmin = me.is_system_admin === 1;
  const canManageVault = me.role === "pm" || isSystemAdmin;
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState(initialProjectFilter);
  const [matkulFilter, setMatkulFilter] = useState("all");
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [workspaceFilter, setWorkspaceFilter] = useState(isSystemAdmin ? "all" : "");
  const [adminWorkspaces, setAdminWorkspaces] = useState<
    Array<{
      id: number;
      name: string;
      archived_at: string | null;
      has_system_admin: number;
      vault_file_count: number;
    }>
  >([]);
  const [adminProjects, setAdminProjects] = useState<
    Array<Pick<ProjectSummary, "id" | "name" | "semester" | "courses">>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const effectiveQuery = query.trim() || globalQuery.trim();

  useEffect(() => {
    setProjectFilter(initialProjectFilter);
    setMatkulFilter("all");
  }, [initialProjectFilter]);

  useEffect(() => {
    if (!isSystemAdmin) return;
    let cancelled = false;
    void api.getAdminWorkspaces()
      .then((result) => {
        if (!cancelled) {
          setAdminWorkspaces(result.workspaces.map(({ id, name, archived_at, has_system_admin, vault_file_count }) => ({
            id,
            name,
            archived_at,
            has_system_admin,
            vault_file_count,
          })));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t("Failed to load workspaces."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isSystemAdmin, t]);

  useEffect(() => {
    if (!isSystemAdmin || workspaceFilter === "all" || !workspaceFilter) {
      setAdminProjects([]);
      return;
    }
    let cancelled = false;
    void api.getAdminWorkspaceProjects(Number(workspaceFilter))
      .then((result) => {
        if (!cancelled) setAdminProjects(result.projects);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t("Failed to load group projects."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isSystemAdmin, workspaceFilter, t]);

  async function loadFiles(
    q = effectiveQuery,
    pid = projectFilter,
    matkul = matkulFilter,
    groupId = workspaceFilter,
    options?: { silent?: boolean }
  ) {
    const silent = options?.silent ?? false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await api.getFiles({
        q,
        project_id: pid,
        matkul,
        workspace_id: isSystemAdmin ? groupId || "all" : undefined,
      });
      setFiles(res.files);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : t("Failed to load vault files."));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFiles(effectiveQuery, projectFilter, matkulFilter);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveQuery, projectFilter, matkulFilter, workspaceFilter]);

  useEffect(() => {
    const refreshSilently = () => {
      if (document.visibilityState === "hidden") return;
      void loadFiles(effectiveQuery, projectFilter, matkulFilter, workspaceFilter, {
        silent: true,
      });
    };
    const interval = window.setInterval(refreshSilently, 5000);
    window.addEventListener("focus", refreshSilently);
    document.addEventListener("visibilitychange", refreshSilently);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshSilently);
      document.removeEventListener("visibilitychange", refreshSilently);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveQuery, projectFilter, matkulFilter, workspaceFilter]);

  const visibleProjects = isSystemAdmin ? adminProjects : projects;
  const showProjectFilter = !isSystemAdmin || workspaceFilter !== "all";
  const selectedProject = visibleProjects.find((project) => String(project.id) === projectFilter);
  const showCourseFilter =
    projectFilter !== "all" &&
    projectFilter !== "unassigned" &&
    selectedProject !== undefined;
  const matkulOptions = [...new Set([
    ...(selectedProject?.courses ?? []),
    ...files.flatMap((file) => matkulNames(file.matkul)),
  ])].sort((a, b) => a.localeCompare(b));
  const defaultWorkspaceId =
    workspaceFilter && workspaceFilter !== "all"
      ? Number(workspaceFilter)
      : me.workspace_id;

  async function handleDelete(file: VaultFile) {
    if (!window.confirm(t('Delete "{title}" from the Vault?', { title: file.title }))) return;
    try {
      await api.deleteFile(file.id);
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Failed to delete file."));
    }
  }

  const hasActiveFilter =
    Boolean(query.trim()) ||
    projectFilter !== "all" ||
    matkulFilter !== "all" ||
    (isSystemAdmin && workspaceFilter !== "all");

  return (
    <>
      <ViewHead
        title={t("Vault")}
        sub={t("Find assignments, materials, presentations, and project links quickly.")}
        id="fy-h-vault"
      >
        <AddFileDialog
          projects={projects}
          isSystemAdmin={isSystemAdmin}
          adminWorkspaces={adminWorkspaces}
          defaultWorkspaceId={defaultWorkspaceId}
          lockWorkspace={isSystemAdmin && workspaceFilter !== "all"}
          onCreated={() => loadFiles()}
          trigger={
            <Magnetic className="fy-primary">
              <Plus className="h-5 w-5" />
              {t("Add link")}
            </Magnetic>
          }
        />
      </ViewHead>

      <motion.div variants={fileV} className="mb-5">
        <FernlyCard className="!p-3 sm:!p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                aria-label={t("Search vault files")}
                placeholder={t("Search title, subject, project, semester, or link...")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-11 w-full rounded-full border border-border bg-muted pl-10 pr-4 text-sm outline-none focus-visible:border-[var(--fy-600)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSystemAdmin && (
                <Select
                  value={workspaceFilter}
                  onValueChange={(value) => {
                    setWorkspaceFilter(value);
                    setProjectFilter("all");
                    setMatkulFilter("all");
                    onClearInitialFilter?.();
                  }}
                >
                  <SelectTrigger className="h-11 w-48 rounded-full bg-muted" aria-label={t("Filter groups")}>
                    <SelectValue placeholder={t("All groups")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All groups")}</SelectItem>
                    {adminWorkspaces
                      .filter((workspace) => !workspace.archived_at || workspace.vault_file_count > 0)
                      .map((workspace) => (
                      <SelectItem key={workspace.id} value={String(workspace.id)}>
                        {workspace.name}
                        {workspace.has_system_admin === 1 ? ` · ${t("Miki's admin group")}` : ""}
                        {workspace.archived_at ? ` (${t("Archived")})` : ""}
                      </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}

              {showProjectFilter && (
                <Select
                  value={projectFilter}
                  onValueChange={(v) => {
                    setProjectFilter(v);
                    setMatkulFilter("all");
                    onClearInitialFilter?.();
                  }}
                >
                  <SelectTrigger
                    className="h-11 w-48 rounded-full bg-muted"
                    aria-label={t("Filter projects")}
                  >
                    <SelectValue placeholder={t("All projects")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All projects")}</SelectItem>
                    <SelectItem value="unassigned">{t("General / Archived")}</SelectItem>
                    {visibleProjects.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}{p.semester ? ` · ${p.semester}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {showCourseFilter && (
                <Select value={matkulFilter} onValueChange={setMatkulFilter}>
                  <SelectTrigger
                    className="h-11 w-48 rounded-full bg-muted"
                    aria-label={t("Filter courses")}
                  >
                    <SelectValue placeholder={t("All courses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("All courses")}</SelectItem>
                    {matkulOptions.map((matkul) => (
                      <SelectItem key={matkul} value={matkul}>
                        {matkul}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setProjectFilter("all");
                    setMatkulFilter("all");
                    if (isSystemAdmin) setWorkspaceFilter("all");
                    onClearInitialFilter?.();
                  }}
                  className="fy-chip fy-focus inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm font-medium"
                >
                  <X className="size-3.5" />
                  {t("Clear")}
                </button>
              )}
            </div>
          </div>
        </FernlyCard>
      </motion.div>

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-[20px] bg-card/70" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <FernlyCard className="py-12">
          <div className="space-y-2 text-center">
            <FolderArchive className="mx-auto size-9 text-muted-foreground/50" />
            <p className="font-semibold">{t("No vault links found")}</p>
            <p className="text-sm text-muted-foreground">
              {hasActiveFilter || globalQuery.trim()
                ? t("Try clearing your search or changing filters.")
                : t("Save your first Google Drive or Git repository link above.")}
            </p>
          </div>
        </FernlyCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {files.map((file) => (
            <FernlyCard
              key={file.id}
              lift
              className="flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {file.project_name && (
                      <Badge className="rounded-full border-indigo-600 bg-indigo-700 text-[11px] text-white dark:border-indigo-300 dark:bg-indigo-200 dark:text-indigo-950">
                        {file.project_name}
                      </Badge>
                    )}
                    {matkulNames(file.matkul).length > 0
                      ? matkulNames(file.matkul).map((matkul) => (
                          <Badge
                            key={matkul}
                            variant="outline"
                            className={`rounded-full text-[11px] ${MATKUL_COLORS[matkul.toLowerCase()] ?? ""}`}
                          >
                            {matkul}
                          </Badge>
                        ))
                      : !file.project_name && file.type && (
                      <Badge variant="secondary" className="rounded-full">
                        {t(TYPE_LABELS[file.type] ?? file.type)}
                      </Badge>
                      )}
                    {file.project_semester &&
                      file.project_semester !== file.project_name && (
                      <Badge variant="outline" className="rounded-full text-[11px]">
                        {file.project_semester}
                      </Badge>
                    )}
                    {isSystemAdmin && file.workspace_name && (
                    <Badge variant="outline" className="rounded-full text-[11px]">
                      {file.workspace_name}
                    </Badge>
                    )}
                  </div>
                  <h2 className="text-[16px] font-semibold leading-snug">
                    <Highlight text={file.title} q={effectiveQuery} />
                  </h2>
                  {file.uploaded_by_name && (
                    <p className="text-xs text-muted-foreground">
                      {t("Added by {name}", { name: file.uploaded_by_name })}
                    </p>
                  )}
                </div>

              </div>

              {canManageVault && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border/70 py-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t("Vault item actions")}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <AddFileDialog
                      projects={projects}
                      isSystemAdmin={isSystemAdmin}
                      adminWorkspaces={adminWorkspaces}
                      defaultWorkspaceId={file.workspace_id ?? me.workspace_id}
                      initialFile={file}
                      onCreated={() => loadFiles()}
                      trigger={
                        <button
                          type="button"
                          aria-label={t("Edit {title}", { title: file.title })}
                          className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                        >
                          <Pencil className="size-3.5" />
                          {t("Edit")}
                        </button>
                      }
                    />
                    <button
                      type="button"
                      aria-label={t("Delete {title}", { title: file.title })}
                      onClick={() => void handleDelete(file)}
                      className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/40 bg-[var(--fy-rose-bg)] px-3 text-xs font-medium text-[var(--fy-rose)] transition-colors hover:border-[var(--fy-rose)]"
                    >
                      <Trash2 className="size-3.5" />
                      {t("Delete")}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t pt-3.5">
                {isSafeHttpUrl(file.drive_url) && (
                  <a
                    href={file.drive_url!}
                    target="_blank"
                    rel="noreferrer"
                    className="fy-chip fy-focus inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors"
                  >
                    {file.type === "Other" ? (
                      <ExternalLink className="size-3.5" />
                    ) : (
                      <HardDrive className="size-3.5 text-amber-600" />
                    )}
                    {file.type === "Other" ? t("Open link") : t("Open Drive")}
                    <ExternalLink className="size-3" />
                  </a>
                )}
                {isSafeHttpUrl(file.repo_url) && (
                  <a
                    href={file.repo_url!}
                    target="_blank"
                    rel="noreferrer"
                    className="fy-chip fy-focus inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors"
                  >
                    <GitBranch className="size-3.5" />
                    {t("Open Git")}
                    <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </FernlyCard>
          ))}
        </div>
      )}
    </>
  );
}
