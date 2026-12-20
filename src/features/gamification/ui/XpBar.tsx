import type { LevelProgress } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";
import { Progress, ProgressIndicator, ProgressTrack } from "@/shared/ui";

export interface XpBarProps {
  level: LevelProgress;
  locale?: Locale;
  className?: string;
}

/**
 * XP bar for the current level. The width transition is capped at 200 ms and
 * disabled under `prefers-reduced-motion` (the global reduced-motion rule is
 * the second guard).
 */
export function XpBar({ level, locale = "pt-BR", className }: XpBarProps) {
  const percent = Math.round(level.progress * 100);

  return (
    <div data-slot="xp-bar" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="label-mono">{t(locale, "gamification.xp")}</span>
        <span
          data-testid="xp-total"
          className="font-mono text-label-mono text-text-primary"
        >
          {level.xpTotal} / {level.nextLevelAt} XP
        </span>
      </div>
      <Progress
        value={percent}
        aria-label={t(locale, "gamification.xp")}
        className="gap-0"
      >
        <ProgressTrack>
          <ProgressIndicator className="motion-reduce:transition-none" />
        </ProgressTrack>
      </Progress>
      <p className="text-body-sm text-text-secondary">
        {level.xpToNextLevel} {t(locale, "gamification.xpToNext")}
      </p>
    </div>
  );
}
