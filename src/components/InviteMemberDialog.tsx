import { useState, type FormEvent, type ReactNode } from "react";
import { Check, Copy, UserPlus } from "lucide-react";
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

export function InviteMemberDialog({ trigger }: { trigger?: ReactNode } = {}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"member" | "pm">("member");
  const [inviteUrl, setInviteUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setName("");
    setUsername("");
    setRole("member");
    setInviteUrl("");
    setError(null);
    setCopied(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.createInvite({ name: name.trim(), username: username.trim(), role });
      setInviteUrl(`${window.location.origin}/login#invite=${encodeURIComponent(result.invite_code)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not create invite."));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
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
          <Button size="sm"><UserPlus className="size-4" /> {t("Invite teammate")}</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Invite a teammate")}</DialogTitle>
          <DialogDescription>
            {t("Create a one-time link for this workspace. It expires in 7 days; share it privately.")}
          </DialogDescription>
        </DialogHeader>
        {inviteUrl ? (
          <div className="space-y-3">
            <Label htmlFor="invite-link">{t("One-time invite link")}</Label>
            <Input id="invite-link" readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" className="w-full" onClick={() => void copyInvite()}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t("Copied") : t("Copy invite link")}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t("The link can be used once to create an account. It is not recoverable after closing this dialog.")}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-name">{t("Teammate name")}</Label>
              <Input id="invite-name" required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-username">{t("Username")}</Label>
              <Input id="invite-username" required minLength={3} maxLength={32} value={username} onChange={(event) => setUsername(event.target.value)} placeholder={t("e.g. rio")} />
            </div>
            <label htmlFor="invite-role" className="block space-y-1.5 text-sm font-medium">
              {t("Workspace role")}
              <select id="invite-role" value={role} onChange={(event) => setRole(event.target.value as "member" | "pm")} className="w-full rounded-md border bg-background px-3 py-2 text-sm font-normal">
                <option value="member">{t("Member")}</option>
                <option value="pm">{t("Project manager")}</option>
              </select>
            </label>
            {error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
              <Button type="submit" disabled={submitting}>{submitting ? t("Creating...") : t("Create invite")}</Button>
            </DialogFooter>
          </form>
        )}
        {inviteUrl && error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
