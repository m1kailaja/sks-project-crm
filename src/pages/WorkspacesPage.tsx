import { useEffect, useState, type FormEvent } from "react";
import { Building2, Pencil, Plus, RefreshCw, Trash2, Users, X } from "lucide-react";
import { BulkInviteDialog } from "@/components/BulkInviteDialog";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";
import type { Member } from "@/lib/types";

type Workspace = {
  id: number;
  name: string;
  created_at: string;
  archived_at: string | null;
  member_count: number;
  has_system_admin: number;
  vault_file_count: number;
};

type MemberDraft = {
  id: number;
  name: string;
  username: string;
  role: "pm" | "member";
};

export function WorkspacesPage({
  onWorkspaceOptionsChanged,
}: {
  onWorkspaceOptionsChanged?: (workspaces: Workspace[]) => void;
}) {
  const { t } = useLanguage();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceName, setWorkspaceName] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<{ workspace: string } | null>(null);
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<number | null>(null);
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState("");
  const [expandedWorkspaceId, setExpandedWorkspaceId] = useState<number | null>(null);
  const [membersByWorkspace, setMembersByWorkspace] = useState<Record<number, Member[]>>({});
  const [loadingMembersFor, setLoadingMembersFor] = useState<number | null>(null);
  const [editingMember, setEditingMember] = useState<MemberDraft | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  async function loadWorkspaces() {
    setError(null);
    setLoading(true);
    try {
      const result = await api.getAdminWorkspaces();
      setWorkspaces(result.workspaces);
      onWorkspaceOptionsChanged?.(result.workspaces);
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not load workspaces."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkspaces();
  }, []);

  async function loadMembers(workspaceId: number) {
    setLoadingMembersFor(workspaceId);
    setError(null);
    try {
      const result = await api.getAdminWorkspaceMembers(workspaceId);
      setMembersByWorkspace((current) => ({ ...current, [workspaceId]: result.members }));
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not load group members."));
    } finally {
      setLoadingMembersFor(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setCreated(null);
    setSubmitting(true);
    try {
      const result = await api.createAdminWorkspace({
        workspace_name: workspaceName,
      });
      setCreated({ workspace: result.workspace.name });
      setWorkspaceName("");
      await loadWorkspaces();
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not create workspace."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveWorkspace(event: FormEvent<HTMLFormElement>, workspaceId: number) {
    event.preventDefault();
    setError(null);
    setBusyAction(`workspace-${workspaceId}`);
    try {
      await api.updateAdminWorkspace(workspaceId, workspaceNameDraft);
      setEditingWorkspaceId(null);
      setNotice(t("Group name updated."));
      await loadWorkspaces();
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not update the group."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleArchiveWorkspace(workspace: Workspace) {
    const confirmed = window.confirm(t(
      'Archive "{name}"? Its member accounts will be disabled, while project, task, and Vault data will be kept for you.',
      { name: workspace.name }
    ));
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    setBusyAction(`workspace-${workspace.id}`);
    try {
      await api.archiveAdminWorkspace(workspace.id);
      if (expandedWorkspaceId === workspace.id) setExpandedWorkspaceId(null);
      setNotice(t(
        '"{name}" was archived. Its data remains available in the Vault.',
        { name: workspace.name }
      ));
      await loadWorkspaces();
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not archive the group."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteArchivedVault(workspace: Workspace) {
    if (workspace.vault_file_count < 1) return;
    const confirmed = window.confirm(t(
      'Permanently delete all {count} Vault entries from archived group "{name}" (#{id})? This cannot be undone. Projects, tasks, accounts, and the original files in Drive or Git will remain.',
      { count: workspace.vault_file_count, name: workspace.name, id: workspace.id }
    ));
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    setBusyAction(`vault-${workspace.id}`);
    try {
      const result = await api.deleteAdminArchivedWorkspaceVault(workspace.id);
      setNotice(
        t(
          '{count} Vault {entries} deleted from "{name}" (#{id}). The group and its other data remain.',
          {
            count: result.deleted_count,
            entries: t(result.deleted_count === 1 ? "entry" : "entries"),
            name: workspace.name,
            id: workspace.id,
          }
        )
      );
      await loadWorkspaces();
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not delete the group's Vault data."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMember) return;
    setError(null);
    setBusyAction(`member-${editingMember.id}`);
    try {
      await api.updateAdminMember(editingMember.id, {
        name: editingMember.name,
        username: editingMember.username,
        role: editingMember.role,
      });
      const workspaceId = expandedWorkspaceId;
      setEditingMember(null);
      if (workspaceId !== null) await loadMembers(workspaceId);
      setNotice(t("Member account updated."));
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not update the member."));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteMember(member: Member) {
    const confirmed = window.confirm(t(
      "Permanently delete {name} (@{username})? Help conversations will be removed, Vault files will remain without uploader attribution, and primary tasks must be reassigned first.",
      { name: member.name, username: member.username ?? member.email }
    ));
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    setBusyAction(`member-${member.id}`);
    try {
      await api.deleteAdminMember(member.id);
      if (expandedWorkspaceId !== null) await loadMembers(expandedWorkspaceId);
      setNotice(t("{name}'s account was deleted.", { name: member.name }));
      await loadWorkspaces();
    } catch (reason) {
      setError(reason instanceof Error ? t(reason.message) : t("Could not delete the member account."));
    } finally {
      setBusyAction(null);
    }
  }

  const activeWorkspaces = workspaces.filter((workspace) => !workspace.archived_at);
  const archivedWorkspaces = workspaces.filter((workspace) => workspace.archived_at);

  return (
    <section className="mx-auto w-full max-w-5xl">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--fy-mark)]">
          {t("Owner controls")}
        </p>
        <h1 id="fy-h-workspaces" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          {t("Workspaces")}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          {t("Manage groups and their accounts. Each group keeps its own projects, tasks, team, and files; your admin account can manage Vault links across groups.")}
        </p>
      </header>

      {(error || notice) && (
        <p
          role={error ? "alert" : "status"}
          className={`mb-4 rounded-xl p-3 text-sm ${
            error
              ? "bg-[var(--fy-rose-bg)] text-[var(--fy-rose)]"
              : "bg-[var(--fy-soft)] text-foreground"
          }`}
        >
          {error ?? notice}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-[var(--fy-shadow)]">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[var(--fy-soft)] text-[var(--fy-mark)]">
              <Building2 className="size-5" />
            </span>
            <div>
              <h2 className="font-semibold">{t("Existing groups")}</h2>
              <p className="text-xs text-muted-foreground">{t("Edit group details and manage member accounts")}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadWorkspaces()}
              aria-label={t("Refresh workspace list")}
              className="fy-focus ml-auto grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <RefreshCw className="size-4" />
            </button>
          </div>

          {loading ? (
            <p className="mt-5 text-sm text-muted-foreground">{t("Loading workspaces…")}</p>
          ) : activeWorkspaces.length ? (
            <ul className="mt-5 divide-y divide-border">
              {activeWorkspaces.map((workspace) => {
                const members = membersByWorkspace[workspace.id] ?? [];
                const isExpanded = expandedWorkspaceId === workspace.id;
                const isBusy = busyAction === `workspace-${workspace.id}`;
                return (
                  <li key={workspace.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      {editingWorkspaceId === workspace.id ? (
                        <form
                          onSubmit={(event) => void handleSaveWorkspace(event, workspace.id)}
                          className="flex min-w-[220px] flex-1 items-center gap-2"
                        >
                          <input
                            autoFocus
                            required
                            maxLength={120}
                            aria-label={t("Group name")}
                            value={workspaceNameDraft}
                            onChange={(event) => setWorkspaceNameDraft(event.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          />
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="fy-primary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-60"
                          >
                            {t("Save")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingWorkspaceId(null)}
                            aria-label={t("Cancel group edit")}
                            className="grid size-8 place-items-center rounded-lg hover:bg-muted"
                          >
                            <X className="size-4" />
                          </button>
                        </form>
                      ) : (
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{workspace.name}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {t("Group #{id} · {count} active accounts", {
                              id: workspace.id,
                              count: workspace.member_count,
                            })}
                            {workspace.has_system_admin === 1 && ` · ${t("Miki's admin group")}`}
                          </span>
                        </span>
                      )}
                      {editingWorkspaceId !== workspace.id && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setWorkspaceNameDraft(workspace.name);
                              setEditingWorkspaceId(workspace.id);
                            }}
                            aria-label={t("Edit {name}", { name: workspace.name })}
                            className="fy-focus inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium hover:bg-muted"
                          >
                            <Pencil className="size-3.5" />
                            {t("Edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isExpanded) {
                                setExpandedWorkspaceId(null);
                                setEditingMember(null);
                              } else {
                                setExpandedWorkspaceId(workspace.id);
                                void loadMembers(workspace.id);
                              }
                            }}
                            className="fy-focus inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium hover:bg-muted"
                          >
                            <Users className="size-3.5" />
                            {t(isExpanded ? "Hide members" : "Manage members")}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || workspace.has_system_admin === 1}
                            onClick={() => void handleArchiveWorkspace(workspace)}
                            aria-label={t("Archive {name}", { name: workspace.name })}
                            title={workspace.has_system_admin === 1 ? t("The group containing your system admin account cannot be archived.") : undefined}
                            className="fy-focus inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/40 px-3 text-xs font-medium text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)] disabled:opacity-60"
                          >
                            <Trash2 className="size-3.5" />
                            {t("Archive")}
                          </button>
                        </div>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="mt-4 rounded-xl bg-muted/50 p-3">
                        <div className="mb-3 flex justify-end">
                          <BulkInviteDialog
                            workspaceId={workspace.id}
                            trigger={
                              <button
                                type="button"
                                className="fy-focus inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium hover:bg-muted"
                              >
                                <Users className="size-3.5" />
                                {t("Invite up to 4")}
                              </button>
                            }
                          />
                        </div>
                        {loadingMembersFor === workspace.id ? (
                          <p className="text-sm text-muted-foreground">{t("Loading members…")}</p>
                        ) : members.length ? (
                          <ul className="divide-y divide-border">
                            {members.map((member) => (
                              <li key={member.id} className="py-3 first:pt-0 last:pb-0">
                                {editingMember?.id === member.id ? (
                                  <form onSubmit={(event) => void handleSaveMember(event)} className="grid gap-2 sm:grid-cols-[1fr_1fr_120px_auto_auto]">
                                    <input
                                      required
                                      maxLength={120}
                                      aria-label={t("Member name")}
                                      value={editingMember.name}
                                      onChange={(event) => setEditingMember({ ...editingMember, name: event.target.value })}
                                      className="rounded-lg border border-input bg-background px-3 py-2 text-xs"
                                    />
                                    <input
                                      required
                                      minLength={3}
                                      maxLength={32}
                                      aria-label={t("Username")}
                                      value={editingMember.username}
                                      onChange={(event) => setEditingMember({ ...editingMember, username: event.target.value })}
                                      className="rounded-lg border border-input bg-background px-3 py-2 text-xs"
                                    />
                                    <select
                                      aria-label={t("Member role")}
                                      value={editingMember.role}
                                      onChange={(event) => setEditingMember({
                                        ...editingMember,
                                        role: event.target.value as "pm" | "member",
                                      })}
                                      className="rounded-lg border border-input bg-background px-2 py-2 text-xs"
                                    >
                                      <option value="pm">{t("PM")}</option>
                                      <option value="member">{t("Member")}</option>
                                    </select>
                                    <button
                                      type="submit"
                                      disabled={busyAction === `member-${member.id}`}
                                      className="fy-primary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-60"
                                    >
                                      {t("Save")}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMember(null)}
                                      className="rounded-lg px-2 py-2 text-xs hover:bg-muted"
                                    >
                                      {t("Cancel")}
                                    </button>
                                  </form>
                                ) : (
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <span className="min-w-0">
                                      <span className="block truncate text-sm font-medium">
                                        {member.name}
                                        {member.is_system_admin === 1 && (
                                          <span className="ml-2 text-[10px] font-semibold text-[var(--fy-mark)]">{t("System admin · PM")}</span>
                                        )}
                                      </span>
                                      <span className="mt-0.5 block text-xs text-muted-foreground">
                                        @{member.username ?? member.email} · {member.role === "pm" ? t("PM") : t("Member")}
                                      </span>
                                    </span>
                                    {member.is_system_admin !== 1 && (
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingMember({
                                            id: member.id,
                                            name: member.name,
                                            username: member.username ?? "",
                                            role: member.role,
                                          })}
                                          aria-label={t("Edit {name}", { name: member.name })}
                                          className="fy-focus inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-xs hover:bg-background"
                                        >
                                          <Pencil className="size-3" />
                                          {t("Edit")}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busyAction === `member-${member.id}`}
                                          onClick={() => void handleDeleteMember(member)}
                                          aria-label={t("Delete {name}", { name: member.name })}
                                          className="fy-focus inline-flex h-8 items-center gap-1 rounded-full border border-[var(--fy-rose)]/40 px-3 text-xs text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)] disabled:opacity-60"
                                        >
                                          <Trash2 className="size-3" />
                                          {t("Delete")}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-muted-foreground">{t("No active member accounts.")}</p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">{t("No active groups yet.")}</p>
          )}

          {archivedWorkspaces.length > 0 && (
            <div className="mt-6 border-t border-border pt-5">
              <h3 className="text-sm font-semibold">{t("Archived groups")}</h3>
              <ul className="mt-2 divide-y divide-border">
                {archivedWorkspaces.map((workspace) => {
                  const isBusy = busyAction === `vault-${workspace.id}`;
                  return (
                    <li key={workspace.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{workspace.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t("Group #{id} · Accounts disabled · {vaultStatus}", {
                            id: workspace.id,
                            vaultStatus: workspace.vault_file_count > 0
                              ? t("{count} Vault {entries} retained", {
                                  count: workspace.vault_file_count,
                                  entries: t(workspace.vault_file_count === 1 ? "entry" : "entries"),
                                })
                              : t("No Vault entries · group data retained"),
                          })}
                        </span>
                      </span>
                      {workspace.vault_file_count > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteArchivedVault(workspace)}
                          aria-label={t("Delete all Vault data for {name}", { name: workspace.name })}
                          className="fy-focus inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--fy-rose)]/40 px-3 text-xs font-medium text-[var(--fy-rose)] hover:bg-[var(--fy-rose-bg)] disabled:opacity-60"
                        >
                          <Trash2 className="size-3.5" />
                          {isBusy ? t("Deleting…") : t("Delete Vault data")}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-[var(--fy-shadow)]">
          <h2 className="font-semibold">{t("Create a group")}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t("Miki is automatically the PM and system admin for this group. Add members with an invite; no extra PM account or password is needed.")}
          </p>
          {created && (
            <p role="status" className="mt-4 rounded-xl bg-[var(--fy-soft)] p-3 text-sm leading-5 text-foreground">
              {t('"{name}" is ready. Miki is its PM/admin; invite members to get started.', {
                name: created.workspace,
              })}
            </p>
          )}
          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <label className="block space-y-1.5 text-xs font-medium">
              {t("Group name")}
              <input required maxLength={120} value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </label>
            <button type="submit" disabled={submitting} className="fy-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:cursor-wait disabled:opacity-60">
              <Plus className="size-4" />
              {submitting ? t("Creating group…") : t("Create isolated group")}
            </button>
          </form>
        </section>
      </div>
    </section>
  );
}
