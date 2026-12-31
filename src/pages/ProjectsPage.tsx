import { Calendar, FolderArchive, FolderKanban, Trash2 } from "lucide-react";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { ProgressBar } from "@/components/ProgressBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Member, ProjectSummary } from "@/lib/types";
import { formatShortDate } from "@/lib/utils";

export function ProjectsPage({
  me,
  projects,
  members,
  onRefresh,
  onDeleteProject,
  onOpenVaultForProject,
}: {
  me: Member;
  projects: ProjectSummary[];
  members: Member[];
  onRefresh: () => Promise<void>;
  onDeleteProject: (id: number, name: string) => Promise<void>;
  onOpenVaultForProject: (projectId: number) => void;
}) {
  const isPM = me.role === "pm";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            {isPM
              ? "Create projects with semesters and deadlines, assign tasks, and track completion."
              : "Browse active and past team projects and jump into their vault files."}
          </p>
        </div>
        {isPM && <CreateProjectDialog onCreated={onRefresh} />}
      </div>

      {projects.length === 0 ? (
        <Card className="py-12">
          <CardContent className="flex flex-col items-center justify-center gap-3 text-center">
            <FolderKanban className="size-10 text-muted-foreground/50" />
            <div className="space-y-1">
              <p className="font-medium">No projects yet</p>
              <p className="text-sm text-muted-foreground">
                {isPM
                  ? "Create your first project to start assigning tasks."
                  : "A PM can add projects for your team."}
              </p>
            </div>
            {isPM && <CreateProjectDialog onCreated={onRefresh} />}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {projects.map((project) => (
            <Card key={project.id} className="flex flex-col justify-between gap-4">
              <CardHeader className="pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{project.name}</CardTitle>
                      {project.semester && (
                        <Badge variant="secondary">{project.semester}</Badge>
                      )}
                      {project.overdue > 0 && (
                        <Badge variant="destructive">
                          Overdue · {project.overdue}
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="flex items-center gap-1.5 text-xs">
                      <Calendar className="size-3.5" />
                      <span>
                        Deadline:{" "}
                        {project.deadline
                          ? formatShortDate(project.deadline)
                          : "No deadline"}
                      </span>
                    </CardDescription>
                  </div>
                  {isPM && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-rose-600"
                      aria-label={`Delete project ${project.name}`}
                      onClick={() => onDeleteProject(project.id, project.name)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <ProgressBar
                  done={project.done}
                  total={project.total}
                  percentage={project.percentage}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span>To do: {project.todo}</span>
                    <span>Doing: {project.doing}</span>
                    <span>Done: {project.done}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenVaultForProject(project.id)}
                    >
                      <FolderArchive className="size-3.5" />
                      <span>Vault ({project.file_count})</span>
                    </Button>
                    {isPM && (
                      <CreateTaskDialog
                        projects={projects}
                        members={members}
                        defaultProjectId={project.id}
                        triggerVariant="secondary"
                        triggerLabel="Add Task"
                        onCreated={onRefresh}
                      />
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
