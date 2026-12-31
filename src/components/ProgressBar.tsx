import { PartyPopper } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ProgressBar({
  done,
  total,
  percentage,
  compact = false,
  className,
}: {
  done: number;
  total: number;
  percentage: number | null;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();
  if (total === 0 || percentage === null) {
    return (
      <div className={cn("space-y-1.5", className)}>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-muted-foreground">{t("No tasks yet")}</span>
          <span className="text-muted-foreground tabular-nums">—</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-100" aria-label={t("No tasks yet")} />
      </div>
    );
  }

  const isComplete = percentage === 100;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-foreground tabular-nums">
          {done} / {total} {t("done")}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 font-semibold tabular-nums",
            isComplete ? "text-emerald-700" : "text-slate-700"
          )}
        >
          {isComplete && !compact && (
            <PartyPopper className="size-3.5 text-emerald-600" aria-hidden="true" />
          )}
          <span>{isComplete ? t("100% Complete!") : `${percentage}%`}</span>
        </span>
      </div>
      <Progress
        value={percentage}
        aria-label={t("{done} of {total} tasks done ({percentage}%)", { done, total, percentage })}
        indicatorClassName={isComplete ? "bg-emerald-500" : "bg-primary"}
      />
    </div>
  );
}
