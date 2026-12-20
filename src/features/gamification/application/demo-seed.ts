import { addDays, type CalendarDate, type XpEvent } from "@/lib/domain/kernel";
import { createTask, type Task } from "@/lib/domain/tasks";
import type { Locale } from "@/lib/i18n/dictionary";

import { createGamificationState, type GamificationState } from "./gamification-state";

/** Fixed owner so the daily mission hash is stable for the demo. */
export const DEMO_OWNER_ID = "demo-owner";

const TASK_IDS = {
  architectureRfc: "4b430c12-0265-42da-a653-b302b57f6483",
  etfContribution: "71abf8fc-7ad4-4752-af86-edd7ae02c0f8",
  strengthTraining: "88a8ee20-494d-4504-8b45-d3f1b78a1b63",
} as const;

const TASK_TITLES: Record<Locale, readonly [string, string, string]> = {
  "pt-BR": [
    "Fechar RFC de arquitetura multi-região",
    "Revisar aporte trimestral de ETFs",
    "Treino de força + mobilidade",
  ],
  "en-US": [
    "Finish the multi-region architecture RFC",
    "Review quarterly ETF contribution",
    "Strength training + mobility",
  ],
};

function seedEvents(today: CalendarDate): XpEvent[] {
  return [-2, -1, 0].map((offset) => ({
    kind: "habit_done",
    points: 5,
    refId: null,
    onDate: addDays(today, offset),
  }));
}

function seedTasks(ownerId: string, today: CalendarDate, locale: Locale): Task[] {
  const [rfcTitle, etfTitle, trainingTitle] = TASK_TITLES[locale];
  const createdAt = new Date(`${today}T09:00:00.000Z`);
  const specs = [
    { id: TASK_IDS.architectureRfc, title: rfcTitle, priority: "p1", energy: "alta" },
    { id: TASK_IDS.etfContribution, title: etfTitle, priority: "p2", energy: "media" },
    {
      id: TASK_IDS.strengthTraining,
      title: trainingTitle,
      priority: "p3",
      energy: "baixa",
    },
  ] as const;

  return specs.map((spec) => {
    const created = createTask(
      {
        id: spec.id,
        ownerId,
        title: spec.title,
        priority: spec.priority,
        energy: spec.energy,
      },
      createdAt,
    );
    if (!created.ok) {
      throw new RangeError(`Invalid demo task seed: ${created.error.code}`);
    }
    return created.value;
  });
}

/**
 * Deterministic demo ledger: three habit days (streak 3 → `streak_3` already
 * settled, 30 XP), level 1, and three open tasks. The first completed task
 * unlocks `first_win` once — the E2E path for the micro-win toast.
 */
export function createDemoGamificationState(
  today: CalendarDate,
  locale: Locale = "pt-BR",
): GamificationState {
  return createGamificationState({
    ownerId: DEMO_OWNER_ID,
    today,
    events: seedEvents(today),
    tasks: seedTasks(DEMO_OWNER_ID, today, locale),
  });
}

export const DEMO_TASK_IDS = TASK_IDS;
