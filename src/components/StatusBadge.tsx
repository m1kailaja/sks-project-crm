import { CheckCircle2, Circle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n";
import type { TaskStatus } from "@/lib/types";

const STATUS_META: Record<
  TaskStatus,
  { label: string; variant: "outline" | "info" | "success"; icon: typeof Circle }
> = {
  todo: { label: "To do", variant: "outline", icon: Circle },
  doing: { label: "Doing", variant: "info", icon: Clock },
  done: { label: "Done", variant: "success", icon: CheckCircle2 },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useLanguage();
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant}>
      <Icon className="size-3" aria-hidden="true" />
      <span>{t(meta.label)}</span>
    </Badge>
  );
}
