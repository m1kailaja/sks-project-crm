import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n";

export function ResetMemberPasswordDialog({
  memberId,
  memberName,
}: {
  memberId: number;
  memberName: string;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [resetUrl, setResetUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);

  async function createResetLink() {
    setError(null);
    setCreating(true);
    try {
      const result = await api.createPasswordReset(memberId);
      setResetUrl(`${window.location.origin}/login#reset=${encodeURIComponent(result.reset_code)}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Could not create password reset link."));
    } finally {
      setCreating(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(resetUrl);
      setCopied(true);
    } catch {
      setError(t("Could not copy automatically. Select and copy the reset link above."));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setResetUrl("");
          setError(null);
          setCopied(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline"><KeyRound className="size-3.5" /> {t("Reset password")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Reset {name}'s password", { name: memberName })}</DialogTitle>
          <DialogDescription>
            {t("Create a private, one-time password reset link. It expires in one hour and signs out their active sessions.")}
          </DialogDescription>
        </DialogHeader>
        {resetUrl ? (
          <div className="space-y-3">
            <Input aria-label={t("One-time password reset link")} readOnly value={resetUrl} onFocus={(event) => event.currentTarget.select()} />
            <Button type="button" className="w-full" onClick={() => void copyLink()}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t("Copied") : t("Copy reset link")}
            </Button>
          </div>
        ) : (
          <Button type="button" disabled={creating} onClick={() => void createResetLink()}>
            {creating ? t("Creating link...") : t("Create reset link")}
          </Button>
        )}
        {error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
