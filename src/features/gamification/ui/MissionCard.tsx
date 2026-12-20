import type { DailyMission } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@/shared/ui";

export interface MissionCardProps {
  mission: DailyMission;
  doneToday: boolean;
  locale?: Locale;
  onComplete: () => void;
  className?: string;
}

/** The day's deterministic mission, with its one-tap completion. */
export function MissionCard({
  mission,
  doneToday,
  locale = "pt-BR",
  onComplete,
  className,
}: MissionCardProps) {
  const title = locale === "en-US" ? mission.titleEn : mission.titlePt;

  return (
    <Card data-slot="mission-card" data-testid="mission-card" className={cn(className)}>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <span className="label-mono">{t(locale, "gamification.dailyMission")}</span>
          <Badge variant={doneToday ? "live" : "accent"}>+{mission.xp} XP</Badge>
        </div>
        <CardTitle data-testid="mission-title">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-3">
        <span data-testid="mission-status" className="text-body-sm text-text-secondary">
          {doneToday
            ? t(locale, "gamification.missionDone")
            : t(locale, "gamification.missionComplete")}
        </span>
        <Button
          data-testid="mission-complete"
          variant={doneToday ? "ghost" : "primary"}
          size="md"
          disabled={doneToday}
          onClick={onComplete}
        >
          {doneToday
            ? t(locale, "gamification.taskDone")
            : t(locale, "gamification.missionComplete")}
        </Button>
      </CardContent>
    </Card>
  );
}
