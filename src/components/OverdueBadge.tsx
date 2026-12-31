import { AlertTriangle, Hourglass } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function OverdueBadge({
  isOverdue,
  daysOverdue,
}: {
  isOverdue: boolean;
  daysOverdue: number;
}) {
  if (!isOverdue) return null;
  return (
    <Badge variant="destructive" role="status">
      <AlertTriangle className="size-3" aria-hidden="true" />
      <span>
        Overdue · {daysOverdue}d late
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
  if (!isStale) return null;
  return (
    <Badge variant="warning" role="status">
      <Hourglass className="size-3" aria-hidden="true" />
      <span>Stale · {daysSinceUpdate}d idle</span>
    </Badge>
  );
}
