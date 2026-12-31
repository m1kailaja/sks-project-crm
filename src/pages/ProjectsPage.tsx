import { Calendar, FolderArchive, FolderKanban, Plus, Trash2 } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import {
  FernlyCard,
  Highlight,
  Magnetic,
  ViewHead,
  picoForId,
} from "@/components/fernly/primitives";
import { ProgressBar } from "@/components/ProgressBar";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n";
import type { Member, ProjectSummary } from "@/lib/types";
import { formatShortDate } from "@/lib/utils";

export function ProjectsPage({
  me,
  q,
  projects,
  members,
  onRefresh,
  onDeleteProject,
  onOpenVaultForProject,
}: {
  me: Member;
  q: string;
  projects: ProjectSummary[];
  members: Member[];
  onRefresh: () => Promise<void>;
  onDeleteProject: (id: number, name: string) => Promise<void>;
  onOpenVaultForProject: (projectId: number) => void;
}) {
  const { t, language } = useLanguage();
  const isPM = me.role === "pm";
  const needle = q.trim().toLowerCase();
  const visible = projects.filter(
    (p) =>
      !needle ||
      p.name.toLowerCase().includes(needle) ||
      (p.semester ?? "").toLowerCase().includes(needle)
  );

  return (
    <>
      <ViewHead
        title={t("Projects")}
        sub={
          isPM
            ? t("Create projects with semesters and deadlines, assign tasks, and track completion.")
            : t("Browse active and past team projects and jump into their vault files.")
        }
        id="fy-h-projects"
      >
        {isPM && (
          <CreateProjectDialog
            onCreated={onRefresh}
            trigger={
              <Magnetic className="fy-primary">
                <Plus className="h-5 w-5" />
                {t("Add Project")}
              </Magnetic>
            }
          />
        )}
      </ViewHead>

      {visible.length === 0 ? (
        <FernlyCard className="py-12">
          <div className="flex flex-col items-center justify-center gap-3 text-center">
            <FolderKanban className="size-10 text-muted-foreground/50" />
            <div className="space-y-1">
              <p className="font-semibold">
                {projects.length === 0 ? t("No projects yet") : t("No projects match your search")}
              </p>
              <p className="text-sm text-muted-foreground">
                {isPM && projects.length === 0
                  ? t("Create your first project to start assigning tasks.")
                  : t("Try clearing the search bar above.")}
              </p>
            </div>
          </div>
        </FernlyCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visible.map((project) => (
            <FernlyCard
              key={project.id}
              lift
              className="flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`fy-pico fy-pico-${picoForId(project.id)} mt-0.5`}
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                        <Highlight text={project.name} q={q} />
                      </h2>
                      {project.semester && (
                        <Badge variant="secondary" className="rounded-full">
                          {project.semester}
                        </Badge>
                      )}
                      {project.overdue > 0 && (
                        <Badge variant="destructive" className="rounded-full">
                          {t("Overdue · {count}", { count: project.overdue })}
                        </Badge>
                      )}
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5" />
                      <span>
                        {t("Deadline")}:{" "}
                        {project.deadline
                          ? formatShortDate(project.deadline, language === "id" ? "id-ID" : "en-US")
                          : t("No deadline")}
                      </span>
                    </p>
                  </div>
                </div>

                {isPM && (
                  <button
                    type="button"
                    aria-label={t("Delete project {name}", { name: project.name })}
                    onClick={() => void onDeleteProject(project.id, project.name)}
                    className="fy-focus grid h-9 w-9 flex-none cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--fy-rose-bg)] hover:text-[var(--fy-rose)]"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>

              <ProgressBar
                done={project.done}
                total={project.total}
                percentage={project.percentage}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3.5">
                <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground tabular-nums">
                  <span>{t("To do")}: {project.todo}</span>
                  <span>{t("Doing")}: {project.doing}</span>
                  <span>{t("Done")}: {project.done}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenVaultForProject(project.id)}
                    className="fy-chip fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors"
                  >
                    <FolderArchive className="size-3.5" />
                    Vault ({project.file_count})
                  </button>
                  {isPM && (
                    <CreateTaskDialog
                      projects={projects}
                      members={members}
                      defaultProjectId={project.id}
                      onCreated={onRefresh}
                      trigger={
                        <button
                          type="button"
                          className="fy-primary fy-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors"
                        >
                          <Plus className="size-3.5" />
                          {t("Add Task")}
                        </button>
                      }
                    />
                  )}
                </div>
              </div>
            </FernlyCard>
          ))}
        </div>
      )}
    </>
  );
}
