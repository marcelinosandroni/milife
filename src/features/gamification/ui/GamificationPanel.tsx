"use client";

import { useMemo, useState } from "react";

import { ACHIEVEMENT_BONUS_XP } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";
import { Badge, Button, Card, CardHeader } from "@/shared/ui";

import {
  applyCompleteMission,
  applyCompleteTask,
  buildGamificationView,
  type GamificationAward,
  type GamificationState,
} from "../application/gamification-state";
import {
  AchievementToast,
  createAchievementToaster,
  pushAchievementToast,
} from "./AchievementToast";
import { achievementLabel } from "./achievement-labels";
import { LevelBadge } from "./LevelBadge";
import { createMicroWinToaster, MicroWinToast, pushMicroWinToast } from "./MicroWinToast";
import { MissionCard } from "./MissionCard";
import { StreakFlame } from "./StreakFlame";
import { XpBar } from "./XpBar";

export interface GamificationPanelProps {
  initialState: GamificationState;
  locale?: Locale;
  className?: string;
}

const ENERGY_LABEL: Record<string, string> = {
  alta: "energia alta",
  media: "energia média",
  baixa: "energia baixa",
};

/**
 * Gamification surface: XP bar, level ring, streak flame, daily mission and
 * task completions. Every value is derived by the pure application layer from
 * the domain rules; the panel only renders and announces the outcomes.
 */
export function GamificationPanel({
  initialState,
  locale = "pt-BR",
  className,
}: GamificationPanelProps) {
  const [state, setState] = useState(initialState);
  const [microToaster] = useState(createMicroWinToaster);
  const [achievementToaster] = useState(createAchievementToaster);
  const view = useMemo(() => buildGamificationView(state), [state]);

  function announce(awards: readonly GamificationAward[]): void {
    for (const award of awards) {
      if (award.kind === "achievement") {
        pushAchievementToast(
          achievementToaster,
          { code: award.code, xp: award.xp },
          locale,
        );
      } else {
        pushMicroWinToast(microToaster, award, locale);
      }
    }
  }

  function handleCompleteTask(taskId: string): void {
    const transition = applyCompleteTask(state, taskId, new Date());
    if (!transition.ok) {
      return;
    }
    setState(transition.outcome.state);
    announce(transition.outcome.awards);
  }

  function handleCompleteMission(): void {
    const transition = applyCompleteMission(state);
    if (!transition.ok) {
      return;
    }
    setState(transition.outcome.state);
    announce(transition.outcome.awards);
  }

  return (
    <div data-slot="gamification-panel" className={className}>
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <div className="flex flex-col gap-5">
            <LevelBadge level={view.level} locale={locale} />
            <XpBar level={view.level} locale={locale} />
          </div>
        </Card>
        <Card className="flex items-center">
          <StreakFlame streak={view.streak} locale={locale} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <MissionCard
          mission={view.mission}
          doneToday={view.missionDoneToday}
          locale={locale}
          onComplete={handleCompleteMission}
        />

        <Card data-testid="task-list">
          <CardHeader>
            <span className="label-mono">{t(locale, "gamification.tasks")}</span>
          </CardHeader>
          <ul className="mt-3 flex flex-col gap-2">
            {view.tasks.map((task) => {
              const done = task.status === "concluida";
              const action = done
                ? t(locale, "gamification.taskDone")
                : t(locale, "gamification.completeTask");
              return (
                <li
                  key={task.id}
                  data-testid={`task-${task.id}`}
                  className="flex items-center justify-between gap-3 rounded-md border border-border-subtle px-3 py-2"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="text-body-md text-text-primary">{task.title}</span>
                    <span className="font-mono text-label-mono text-text-muted">
                      {task.priority ? task.priority.toUpperCase() : "—"} ·{" "}
                      {ENERGY_LABEL[task.energy] ?? task.energy}
                    </span>
                  </div>
                  <Button
                    size="md"
                    variant={done ? "ghost" : "primary"}
                    disabled={done}
                    aria-label={`${action}: ${task.title}`}
                    onClick={() => handleCompleteTask(task.id)}
                  >
                    {action}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card data-testid="achievements-card" className="mt-4">
        <CardHeader>
          <span className="label-mono">{t(locale, "gamification.achievements")}</span>
        </CardHeader>
        {view.achievementsUnlocked.length === 0 ? (
          <p className="mt-2 text-body-sm text-text-secondary">
            {t(locale, "gamification.achievementsEmpty")}
          </p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {view.achievementsUnlocked.map((code) => (
              <li key={code} data-testid={`achievement-${code}`}>
                <Badge variant="accent">
                  {achievementLabel(locale, code)} · +{ACHIEVEMENT_BONUS_XP[code]} XP
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <MicroWinToast toaster={microToaster} locale={locale} />
      <AchievementToast toaster={achievementToaster} locale={locale} />
    </div>
  );
}
