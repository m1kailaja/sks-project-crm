import { useState } from "react";
import { AlertTriangle, CheckCircle2, PartyPopper, Shield } from "lucide-react";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { InviteMemberDialog } from "@/components/InviteMemberDialog";
import { ResetMemberPasswordDialog } from "@/components/ResetMemberPasswordDialog";
import { OverdueBadge, StaleBadge } from "@/components/OverdueBadge";
import { ProgressBar } from "@/components/ProgressBar";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Member, MemberProgress, ProjectSummary } from "@/lib/types";
import { api } from "@/lib/api";
import { formatShortDate, getInitials } from "@/lib/utils";

export function TeamPage({
  me,
  membersProgress,
  projects,
  members,
  onRefresh,
}: {
  me: Member;
  membersProgress: MemberProgress[];
  projects: ProjectSummary[];
  members: Member[];
  onRefresh: () => Promise<void>;
}) {
  const isPM = me.role === "pm";
  const [viewMode, setViewMode] = useState<"all" | "late">("all");
  const [roleError, setRoleError] = useState<string | null>(null);
  const [changingRoleId, setChangingRoleId] = useState<number | null>(null);

  const lateCount = membersProgress.filter((m) => m.overdue > 0).length;
  const visible =
    viewMode === "late"
      ? membersProgress.filter((m) => m.overdue > 0)
      : [...membersProgress].sort((a, b) => {
          if (b.overdue !== a.overdue) return b.overdue - a.overdue;
          return a.name.localeCompare(b.name);
        });

  async function changeRole(member: MemberProgress) {
    setRoleError(null);
    setChangingRoleId(member.id);
    try {
        await api.updateMemberRole(member.id, member.role === "pm" ? "member" : "pm");
        await onRefresh();
    } catch (reason) {
        setRoleError(reason instanceof Error ? reason.message : "Could not update the member role.");
    } finally {
        setChangingRoleId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Team Progress</h1>
          <p className="text-sm text-muted-foreground">
            See every teammate&apos;s progress bar, overdue alerts, and open tasks at a glance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isPM && <InviteMemberDialog />}
          <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as "all" | "late")}>
            <TabsList>
              <TabsTrigger value="all">All ({membersProgress.length})</TabsTrigger>
              <TabsTrigger value="late">
                <AlertTriangle className="size-3.5 text-rose-600" />
                <span>Overdue ({lateCount})</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {roleError && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
          {roleError}
        </p>
      )}

      {visible.length === 0 ? (
        <Card className="py-12">
          <CardContent className="text-center space-y-2">
            <CheckCircle2 className="mx-auto size-9 text-emerald-600" />
            <p className="font-medium">No one is overdue</p>
            <p className="text-sm text-muted-foreground">
              Every teammate is caught up with their due dates.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map((member) => {
            const isComplete = member.total > 0 && member.percentage === 100;
            const hasOverdue = member.overdue > 0;

            return (
              <Card
                key={member.id}
                className={
                  hasOverdue
                    ? "border-rose-200 gap-4"
                    : isComplete
                      ? "border-emerald-200 gap-4"
                      : "gap-4"
                }
              >
                <CardHeader className="pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="size-10">
                        <AvatarFallback
                          className={
                            hasOverdue
                              ? "bg-rose-100 text-rose-800"
                              : isComplete
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-indigo-50 text-indigo-700"
                          }
                        >
                          {getInitials(member.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CardTitle className="text-base truncate">
                            {member.name}
                          </CardTitle>
                          {member.id === me.id && (
                            <Badge variant="outline" className="text-[11px]">
                              You
                            </Badge>
                          )}
                          {member.role === "pm" && (
                            <Badge variant="secondary" className="text-[11px]">
                              <Shield className="size-3" />
                              <span>PM</span>
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="truncate text-xs">
                          @{member.username || member.email}
                        </CardDescription>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      {hasOverdue && (
                        <Badge variant="destructive">
                          <AlertTriangle className="size-3" />
                          <span>Overdue · {member.overdue}</span>
                        </Badge>
                      )}
                      {isComplete && (
                        <Badge variant="success">
                          <PartyPopper className="size-3" />
                          <span>All Done</span>
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <ProgressBar
                    done={member.done}
                    total={member.total}
                    percentage={member.percentage}
                  />

                  <div className="space-y-2 border-t pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Open tasks ({member.open_tasks.length})
                      </p>
                      {isPM && (
                        <div className="flex flex-wrap gap-2">
                          {member.id !== me.id && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={changingRoleId === member.id}
                              onClick={() => void changeRole(member)}
                            >
                              {changingRoleId === member.id
                                ? "Saving..."
                                : member.role === "pm" ? "Make member" : "Promote to PM"}
                            </Button>
                          )}
                          <CreateTaskDialog
                            projects={projects}
                            members={members}
                            defaultAssigneeId={member.id}
                            triggerVariant="outline"
                            triggerLabel="Assign"
                            onCreated={onRefresh}
                          />
                          <ResetMemberPasswordDialog
                            memberId={member.id}
                            memberName={member.name}
                          />
                        </div>
                      )}
                    </div>

                    {member.total === 0 ? (
                      <p className="rounded-md bg-slate-50 px-3 py-2.5 text-xs text-muted-foreground">
                        No tasks yet.
                      </p>
                    ) : member.open_tasks.length === 0 ? (
                      <p className="flex items-center gap-1.5 rounded-md bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                        <PartyPopper className="size-3.5 text-emerald-600" />
                        <span>All {member.total} assigned tasks are Done!</span>
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {member.open_tasks.map((task) => (
                          <li
                            key={task.id}
                            className="flex flex-col gap-1.5 rounded-lg border bg-slate-50/50 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <p className="font-medium text-foreground truncate">
                                {task.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                                <span>{task.project_name}</span>
                                <span>· Due {formatShortDate(task.due_date)}</span>
                                <OverdueBadge
                                  isOverdue={task.is_overdue}
                                  daysOverdue={task.days_overdue}
                                />
                                <StaleBadge
                                  isStale={task.is_stale}
                                  daysSinceUpdate={task.days_since_update}
                                />
                              </div>
                            </div>
                            <div className="shrink-0">
                              <StatusBadge status={task.status} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
