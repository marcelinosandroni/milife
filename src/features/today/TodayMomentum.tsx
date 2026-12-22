import { Check, Target } from "lucide-react";

import { StreakFlame } from "@/features/gamification/ui/StreakFlame";
import { XpBar } from "@/features/gamification/ui/XpBar";
import type { DailyMission, LevelProgress, StreakState } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";

export interface TodayMomentumProps {
  streak: StreakState;
  level: LevelProgress;
  mission: DailyMission;
  missionDone: boolean;
  locale: Locale;
}

/**
 * Momentum column (Stitch 01): streak flame, XP bar and the deterministic
 * daily mission — reuses the gamification widgets so the numbers match the
 * Gamificação screen exactly.
 */
export function TodayMomentum({
  streak,
  level,
  mission,
  missionDone,
  locale,
}: TodayMomentumProps) {
  const missionTitle = locale === "en-US" ? mission.titleEn : mission.titlePt;

  return (
    <section
      data-testid="today-momentum"
      aria-labelledby="today-momentum-heading"
      className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <h2
        id="today-momentum-heading"
        className="text-headline-sm font-semibold text-text-primary"
      >
        {t(locale, "today.momentum")}
      </h2>

      <StreakFlame streak={streak} locale={locale} />
      <XpBar level={level} locale={locale} />

      <div
        data-testid="today-mission"
        data-done={missionDone ? "true" : "false"}
        className={cn(
          "flex items-start gap-2.5 rounded-md border p-3",
          missionDone
            ? "border-secondary/40 bg-mint-accent-glow"
            : "border-border-subtle bg-surface-base",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
            missionDone
              ? "bg-secondary text-on-primary"
              : "border border-border-prominent text-primary-container",
          )}
        >
          {missionDone ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Target className="h-3.5 w-3.5" />
          )}
        </span>
        <div className="min-w-0">
          <p className="font-mono text-label-mono uppercase text-text-secondary">
            {t(locale, "gamification.dailyMission")} · +{mission.xp}{" "}
            {t(locale, "gamification.xp")}
          </p>
          <p className="mt-0.5 text-body-md text-text-primary">{missionTitle}</p>
          {missionDone ? (
            <p className="mt-0.5 text-body-sm text-secondary">
              {t(locale, "gamification.missionDone")}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
