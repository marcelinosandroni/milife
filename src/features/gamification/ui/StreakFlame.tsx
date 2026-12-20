import { Flame } from "lucide-react";

import type { StreakState } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { cn } from "@/shared/lib/cn";

export interface StreakFlameProps {
  streak: StreakState;
  locale?: Locale;
  className?: string;
}

/** Streak counter. A broken chain resets with a friendly line — no penalty. */
export function StreakFlame({ streak, locale = "pt-BR", className }: StreakFlameProps) {
  const active = streak.current > 0;
  const state = streak.broken ? "broken" : active ? "active" : "idle";
  const status = streak.broken
    ? t(locale, "gamification.streakReset")
    : active
      ? t(locale, "gamification.streakToday")
      : t(locale, "gamification.streakIdle");

  return (
    <div
      data-slot="streak-flame"
      data-testid="streak-flame"
      data-state={state}
      className={cn("flex items-center gap-3", className)}
    >
      <Flame
        aria-hidden="true"
        className={cn("size-7 shrink-0", active ? "text-primary" : "text-text-muted")}
      />
      <span className="flex flex-col">
        <span className="label-mono">{t(locale, "gamification.streak")}</span>
        <span className="flex items-baseline gap-1.5">
          <span
            data-testid="streak-count"
            className={cn(
              "font-mono text-headline-sm",
              active ? "text-primary" : "text-text-muted",
            )}
          >
            {streak.current}
          </span>
          <span className="text-body-sm text-text-secondary">
            {t(locale, "gamification.streakDays")}
          </span>
        </span>
        <span data-testid="streak-status" className="text-body-sm text-text-secondary">
          {status}
        </span>
      </span>
    </div>
  );
}
