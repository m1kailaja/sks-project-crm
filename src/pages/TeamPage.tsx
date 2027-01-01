import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PartyPopper,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { BulkInviteDialog } from "@/components/BulkInviteDialog";
import { CreateTaskDialog } from "@/components/CreateTaskDialog";
import { EditMemberDialog } from "@/components/EditMemberDialog";
import { InviteMemberDialog } from "@/components/InviteMemberDialog";
import { OverdueBadge, StaleBadge } from "@/components/OverdueBadge";
import { ProgressBar } from "@/components/ProgressBar";
import { ResetMemberPasswordDialog } from "@/components/ResetMemberPasswordDialog";
import { StatusBadge } from "@/components/StatusBadge";
import {
  FernlyAvatar,
  FernlyCard,
  FernlySeg,
  Highlight,
  Magnetic,
  ViewHead,
  fileV,
  tintForId,
} from "@/components/fernly/primitives";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { Member, MemberProgress, ProjectSummary } from "@/lib/types";
import { formatShortDate } from "@/lib/utils";
import { motion } from "motion/react";

export function TeamPage({
  me,
  q,
  membersProgress,
  projects,
  members,
  onRefresh,
}: {
  me: Member;
  q: string;
  membersProgress: MemberProgress[];
  projects: ProjectSummary[];
  members: Member[];
  onRefresh: () => Promise<void>;
}) {
  const { t, language } = useLanguage();
  const isPM = me.role === "pm";
  const canInvite = isPM || me.is_system_admin === 1;
  const [viewMode, setViewMode] = useState<"all" | "late">("all");
  const [teamActionError, setTeamActionError] = useState<string | null>(null);
  const [changingRoleId, setChangingRoleId] = useState<number | null>(null);
  const needle = q.trim().toLowerCase();

  const lateCount = membersProgress.filter((m) => m.overdue > 0).length;
  const visible = membersProgress
    .filter((m) => {
      if (viewMode === "late" && m.overdue === 0) return false;
      if (needle) {
        return `${m.name} ${m.username ?? ""} ${m.email} ${m.open_tasks
          .map((t) => t.title)
          .join(" ")}`
          .toLowerCase()
          .includes(needle);
      }
      return true;
    })
    .sort((a, b) => {
      if (b.overdue !== a.overdue) return b.overdue - a.overdue;
      return a.name.localeCompare(b.name);
    });

  async function changeRole(member: MemberProgress) {
    setTeamActionError(null);
    setChangingRoleId(member.id);
    try {
      await api.updateMemberRole(member.id, member.role === "pm" ? "member" : "pm");
      await onRefresh();
    } catch (reason) {
      setTeamActionError(
        reason instanceof Error ? reason.message : t("Could not update the member role.")
      );
    } finally {
      setChangingRoleId(null);
    }
  }

  async function removeMember(member: MemberProgress) {
    const confirmed = window.confirm(
      t(
        "Remove {name} from the workspace? Their tasks and history will remain, but they will lose access and all sessions will be revoked.",
        { name: member.name }
      )
    );
    if (!confirmed) return;
    setTeamActionError(null);
    setChangingRoleId(member.id);
    try {
      await api.deactivateMember(member.id);
      await onRefresh();
    } catch (reason) {
      setTeamActionError(
        reason instanceof Error ? reason.message : t("Could not remove the team member.")
      );
    } finally {
      setChangingRoleId(null);
    }
  }

  return (
    <>
      <ViewHead
        title={t("Team")}
        sub={t("Everyone on the workspace, their progress bar, overdue alerts, and open tasks.")}
        id="fy-h-team"
      >
        {canInvite && (
          <>
            <InviteMemberDialog
              trigger={
                <Magnetic className="fy-primary">
                  <UserPlus className="h-5 w-5" />
                  {t("Invite Member")}
                </Magnetic>
              }
            />
            <BulkInviteDialog
              trigger={
                <Magnetic className="fy-chip">
                  <UsersRound className="h-5 w-5" />
                  {t("Invite up to 4")}
                </Magnetic>
              }
            />
          </>
        )}
      </ViewHead>

      <motion.div
        variants={fileV}
        className="mb-4 flex flex-wrap items-center justify-between gap-3"
      >
        <FernlySeg<"all" | "late">
          id="sks-team-filter"
          label={t("Filter team members")}
          value={viewMode}
          onChange={setViewMode}
          options={[
            { id: "all", label: `${t("All")} (${membersProgress.length})` },
            { id: "late", label: `${t("Overdue")} (${lateCount})` },
          ]}
        />
      </motion.div>

      {teamActionError && (
        <p
          role="alert"
          className="mb-4 rounded-2xl border border-[var(--fy-rose)]/30 bg-[var(--fy-rose-bg)] px-4 py-2.5 text-sm font-medium text-[var(--fy-rose)]"
        >
          {teamActionError}
        </p>
      )}

      {visible.length === 0 ? (
        <FernlyCard className="py-12">
          <div className="space-y-2 text-center">
            <CheckCircle2 className="mx-auto size-9 text-[var(--fy-text)]" />
            <p className="font-semibold">
              {viewMode === "late" ? t("No one is overdue") : t("No teammates match your search")}
            </p>
            <p className="text-sm text-muted-foreground">
              {viewMode === "late"
                ? t("Every teammate is caught up with their due dates.")
                : t("Try clearing the search bar.")}
            </p>
          </div>
        </FernlyCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visible.map((member) => {
            const isComplete = member.total > 0 && member.percentage === 100;
            const hasOverdue = member.overdue > 0;

            return (
              <FernlyCard
                key={member.id}
                className={`flex flex-col gap-4 ${
                  hasOverdue
                    ? "ring-1 ring-[var(--fy-rose)]/35"
                    : isComplete
                      ? "ring-1 ring-[var(--fy-600)]/35"
                      : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FernlyAvatar name={member.name} tint={tintForId(member.id)} size={46} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-[16px] font-semibold">
                          <Highlight text={member.name} q={q} />
                        </h2>
                        {member.id === me.id && (
                          <Badge variant="outline" className="rounded-full text-[11px]">
                            {t("You")}
                          </Badge>
                        )}
                        {member.role === "pm" && (
                          <Badge variant="secondary" className="rounded-full text-[11px]">
                            <Shield className="size-3" />
                            <span>PM</span>
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        @{member.username || member.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {hasOverdue && (
                      <Badge variant="destructive" className="rounded-full">
                        <AlertTriangle className="size-3" />
                        <span>{t("Overdue · {count}", { count: member.overdue })}</span>
                      </Badge>
                    )}
                    {isComplete && (
                      <Badge variant="success" className="rounded-full">
                        <PartyPopper className="size-3" />
                        <span>{t("All Done")}</span>
                      </Badge>
                    )}
                  </div>
                </div>

                <ProgressBar
                  done={member.done}
                  total={member.total}
                  percentage={member.percentage}
                />

                <div className="space-y-2.5 border-t pt-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--fy-faint)]">
                      {t("Open tasks")} ({member.open_tasks.length})
                    </p>
                    {isPM && (
                      <div className="flex flex-wrap items-center gap-2">
                        {member.is_system_admin !== 1 && (
                          <EditMemberDialog
                            memberId={member.id}
                            name={member.name}
                            username={member.username ?? ""}
                            onSaved={onRefresh}
                            trigger={
                              <button
                                type="button"
                                className="fy-chip fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium"
                              >
                                <Pencil className="size-3" />
                                {t("Edit")}
                              </button>
                            }
                          />
                        )}
                        {member.id !== me.id && (
                          <button
                            type="button"
                            disabled={changingRoleId === member.id}
                            onClick={() => void changeRole(member)}
                            className="fy-chip fy-focus inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-xs font-medium disabled:opacity-50"
                          >
                            {changingRoleId === member.id
                              ? t("Saving...")
                              : member.role === "pm"
                                ? t("Make member")
                                : t("Promote PM")}
                          </button>
                        )}
                        <CreateTaskDialog
                          projects={projects}
                          members={members}
                          defaultAssigneeId={member.id}
                          onCreated={onRefresh}
                          trigger={
                            <button
                              type="button"
                              disabled={projects.length === 0}
                              className="fy-chip fy-focus inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-medium disabled:opacity-50"
                            >
                              <Plus className="size-3" />
                              {t("Assign")}
                            </button>
                          }
                        />
                        {member.is_system_admin !== 1 && (
                          <ResetMemberPasswordDialog
                            memberId={member.id}
                            memberName={member.name}
                          />
                        )}
                        {member.id !== me.id && (
                          <button
                            type="button"
                            disabled={changingRoleId === member.id}
                            onClick={() => void removeMember(member)}
                            className="fy-focus inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/40 bg-[var(--fy-rose-bg)] px-3 text-xs font-medium text-[var(--fy-rose)] transition-colors hover:border-[var(--fy-rose)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="size-3" />
                            {t("Remove")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {member.total === 0 ? (
                    <p className="rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground">
                      {t("No tasks yet.")}
                    </p>
                  ) : member.open_tasks.length === 0 ? (
                    <p className="flex items-center gap-1.5 rounded-xl bg-[var(--fy-soft)] px-3 py-2.5 text-xs font-semibold text-[var(--fy-text)]">
                      <PartyPopper className="size-3.5" />
                      <span>{t("All {count} assigned tasks are Done!", { count: member.total })}</span>
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {member.open_tasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex flex-col gap-1.5 rounded-xl bg-muted px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="truncate font-semibold text-foreground">
                              {task.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                              <span>{task.project_name}</span>
                              <span>· {t("Due")} {task.due_date
                                ? formatShortDate(task.due_date, language === "id" ? "id-ID" : "en-US")
                                : t("No due date")}</span>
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
              </FernlyCard>
            );
          })}
        </div>
      )}
    </>
  );
}
