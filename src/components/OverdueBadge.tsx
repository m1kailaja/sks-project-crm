import { AlertTriangle, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n";

export function OverdueBadge({
  isOverdue,
  daysOverdue,
}: {
  isOverdue: boolean;
  daysOverdue: number;
}) {
  const { t } = useLanguage();
  if (!isOverdue) return null;
  return (
    <Badge variant="destructive" role="status">
      <AlertTriangle className="size-3" aria-hidden="true" />
      <span>
        {t("Overdue · {count}d late", { count: daysOverdue })}
      </span>
    </Badge>
  );
}

export function StaleBadge({
  isStale,
  daysSinceUpdate,
}: {
  isStale: boolean;
  daysSinceUpdate: number;
}) {
  const { t } = useLanguage();
  if (!isStale) return null;
  return (
    <Badge variant="warning" role="status">
      <Hourglass className="size-3" aria-hidden="true" />
      <span>{t("Stale · {count}d idle", { count: daysSinceUpdate })}</span>
    </Badge>
  );
}
