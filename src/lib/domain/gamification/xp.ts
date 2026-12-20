import type { XpEvent, XpEventKind } from "../kernel";
import { type Priority, taskCompletionXp } from "../tasks";
import { type AchievementCode, achievementXp } from "./achievements";

/** Fixed XP per action from plan §6. */
export const FIXED_ACTION_XP = {
  capture: 1,
  triage: 2,
  habit_done: 5,
  idea_promoted: 15,
  mission_done: 20,
  review_done: 50,
} as const;

export type FixedXpKind = keyof typeof FIXED_ACTION_XP;

/**
 * Input for an XP award. `task_completed` depends on priority (P1 15 · P2 10 ·
 * P3 8 · none 5); `achievement` pays the unlocked code's bonus.
 */
export type XpAward =
  | { kind: FixedXpKind }
  | { kind: "task_completed"; priority: Priority | null }
  | { kind: "achievement"; code: AchievementCode };

export function xpForAction(award: XpAward): number {
  switch (award.kind) {
    case "task_completed":
      return taskCompletionXp(award.priority);
    case "achievement":
      return achievementXp(award.code);
    default:
      return FIXED_ACTION_XP[award.kind];
  }
}

/** Builds the pure `xp_events` row the adapter will persist. */
export function xpEventFor(
  award: XpAward,
  onDate: XpEvent["onDate"],
  refId: XpEvent["refId"] = null,
): XpEvent {
  const kind: XpEventKind = award.kind;
  return {
    kind,
    points: xpForAction(award),
    refId,
    onDate,
  };
}
