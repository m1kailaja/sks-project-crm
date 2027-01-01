import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Pencil } from "lucide-react";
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

export function EditMemberDialog({
  memberId,
  name: initialName,
  username: initialUsername,
  onSaved,
  trigger,
}: {
  memberId: number;
  name: string;
  username: string;
  onSaved: () => Promise<void>;
  trigger?: ReactNode;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setUsername(initialUsername);
    setError(null);
  }, [open, initialName, initialUsername]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.updateMemberProfile(memberId, { name, username });
      await onSaved();
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not update member details."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button type="button" size="sm" variant="outline">
            <Pencil className="size-3.5" />
            {t("Edit")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          <DialogHeader>
            <DialogTitle>{t("Edit team member")}</DialogTitle>
            <DialogDescription>
              {t("Update their display name and sign-in username.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`member-name-${memberId}`}>{t("Display name")}</Label>
            <Input
              id={`member-name-${memberId}`}
              autoComplete="name"
              maxLength={120}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`member-username-${memberId}`}>{t("Username")}</Label>
            <Input
              id={`member-username-${memberId}`}
              autoComplete="username"
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9._\-]+"
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t("Use 3-32 letters, numbers, dots, underscores, or hyphens.")}
            </p>
          </div>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("Saving...") : t("Save changes")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
