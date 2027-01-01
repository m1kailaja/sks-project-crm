import { useState, type FormEvent, type ReactNode } from "react";
import { Check, Copy, Plus, Trash2, UsersRound } from "lucide-react";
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

type InviteDraft = { id: number; name: string; username: string };
type InviteLink = { name: string; username: string; url: string };

function emptyDraft(id: number): InviteDraft {
  return { id, name: "", username: "" };
}

export function BulkInviteDialog({
  workspaceId,
  trigger,
}: {
  workspaceId?: number;
  trigger?: ReactNode;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<InviteDraft[]>([emptyDraft(1)]);
  const [nextId, setNextId] = useState(2);
  const [inviteLinks, setInviteLinks] = useState<InviteLink[]>([]);
  const [copiedUsername, setCopiedUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setMembers([emptyDraft(1)]);
    setNextId(2);
    setInviteLinks([]);
    setCopiedUsername(null);
    setError(null);
  }

  function updateMember(id: number, patch: Partial<InviteDraft>) {
    setMembers((current) =>
      current.map((member) => member.id === id ? { ...member, ...patch } : member)
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const batch = members.map(({ name, username }) => ({
      name: name.trim(),
      username: username.trim(),
    }));
    const usernames = batch.map((member) => member.username.toLowerCase());
    if (new Set(usernames).size !== usernames.length) {
      setError(t("Use a different username for each member in this batch."));
      return;
    }

    setSubmitting(true);
    try {
      const payload = { members: batch };
      const result = workspaceId
        ? await api.createAdminBulkInvites(workspaceId, payload)
        : await api.createBulkInvites(payload);
      setInviteLinks(result.invites.map((invite) => ({
        name: invite.name,
        username: invite.username,
        url: `${window.location.origin}/login#invite=${encodeURIComponent(invite.invite_code)}`,
      })));
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not create invite links.";
      setError(
        t(message.startsWith("Username \"")
          ? "One or more usernames already have an account or invite."
          : message)
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function copyInvite(invite: InviteLink) {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopiedUsername(invite.username);
      setError(null);
    } catch {
      setError(t("Could not copy automatically. Select and copy the invite link above."));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) reset();
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <UsersRound className="size-4" />
            {t("Invite members in bulk")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("Invite members in bulk")}</DialogTitle>
          <DialogDescription>
            {t("Create up to 4 one-time invite links per batch. You can create another batch later; links expire in 7 days.")}
          </DialogDescription>
        </DialogHeader>

        {inviteLinks.length > 0 ? (
          <div className="space-y-4">
            <p role="status" className="text-sm font-medium">
              {t("Created {count} invite links.", { count: inviteLinks.length })}
            </p>
            <div className="space-y-3">
              {inviteLinks.map((invite) => (
                <div key={invite.username} className="space-y-2 rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-semibold">
                      {invite.name} <span className="font-normal text-muted-foreground">@{invite.username}</span>
                    </p>
                    <Button type="button" size="sm" variant="outline" onClick={() => void copyInvite(invite)}>
                      {copiedUsername === invite.username
                        ? <Check className="size-4" />
                        : <Copy className="size-4" />}
                      {copiedUsername === invite.username ? t("Copied") : t("Copy")}
                    </Button>
                  </div>
                  <Input
                    readOnly
                    aria-label={t("Invite link for {name}", { name: invite.name })}
                    value={invite.url}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("Each link can be used once. Share the links privately; they cannot be recovered after closing this dialog.")}
            </p>
            {error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
            <DialogFooter>
              <Button type="button" onClick={() => setOpen(false)}>{t("Done")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-3">
              {members.map((member, index) => (
                <fieldset key={member.id} className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[1fr_1fr_auto]">
                  <legend className="px-1 text-xs font-medium text-muted-foreground">
                    {t("Member")} {index + 1}
                  </legend>
                  <div className="space-y-1.5">
                    <Label htmlFor={`bulk-member-name-${member.id}`}>{t("Name")}</Label>
                    <Input
                      id={`bulk-member-name-${member.id}`}
                      required
                      maxLength={120}
                      value={member.name}
                      onChange={(event) => updateMember(member.id, { name: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`bulk-member-username-${member.id}`}>{t("Username")}</Label>
                    <Input
                      id={`bulk-member-username-${member.id}`}
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="[a-zA-Z0-9._\-]+"
                      title={t("Use letters, numbers, dots, underscores, and hyphens.")}
                      value={member.username}
                      onChange={(event) => updateMember(member.id, { username: event.target.value })}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={members.length === 1}
                    aria-label={t("Remove member row {number}", { number: index + 1 })}
                    onClick={() => setMembers((current) => current.filter((entry) => entry.id !== member.id))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </fieldset>
              ))}
            </div>

            {members.length < 4 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setMembers((current) => [...current, emptyDraft(nextId)]);
                  setNextId((current) => current + 1);
                }}
              >
                <Plus className="size-4" />
                {t("Add another member")}
              </Button>
            )}

            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? t("Creating...") : t("Generate invite links")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
