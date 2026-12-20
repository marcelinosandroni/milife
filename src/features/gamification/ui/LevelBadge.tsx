import type { LevelProgress } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";

export interface LevelBadgeProps {
  level: LevelProgress;
  locale?: Locale;
  className?: string;
}

const RADIUS = 18;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Level number inside a progress ring (≤ 200 ms, reduced-motion aware). */
export function LevelBadge({ level, locale = "pt-BR", className }: LevelBadgeProps) {
  const clamped = Math.min(1, Math.max(0, level.progress));
  const offset = CIRCUMFERENCE * (1 - clamped);

  return (
    <div
      data-slot="level-badge"
      data-testid="level-badge"
      className={cn("flex items-center gap-3", className)}
    >
      <span className="relative inline-flex size-12 shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 44 44"
          className="absolute inset-0 size-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="22"
            cy="22"
            r={RADIUS}
            fill="none"
            strokeWidth="3"
            className="stroke-surface-container-high"
          />
          <circle
            cx="22"
            cy="22"
            r={RADIUS}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            className="stroke-primary transition-[stroke-dashoffset] duration-200 motion-reduce:transition-none"
          />
        </svg>
        <span
          data-testid="level-value"
          className="font-mono text-label-mono font-semibold text-primary"
        >
          {level.level}
        </span>
      </span>
      <span className="flex flex-col">
        <span className="label-mono">{t(locale, "gamification.level")}</span>
        <span className="font-mono text-body-sm text-text-primary">
          {level.levelFloor}–{level.nextLevelAt} XP
        </span>
      </span>
    </div>
  );
}
