import type { AchievementCode } from "@/lib/domain/gamification";
import { xpEventFor } from "@/lib/domain/gamification";
import { toCalendarDate } from "@/lib/domain/kernel";
import type { Repositories } from "@/lib/domain/ports";

/**
 * Unlocks an achievement once per owner and records its bonus XP event only
 * when the unlock is new (the unique owner+code constraint also protects the DB).
 */
export async function awardAchievementIfNew(
  repos: Pick<Repositories, "gamification">,
  ownerId: string,
  code: AchievementCode,
  now: Date,
  refId: string | null = null,
): Promise<number> {
  const unlocked = await repos.gamification.listAchievements();
  if (unlocked.some((record) => record.code === code)) return 0;

  await repos.gamification.unlockAchievement(ownerId, code, now);
  const event = xpEventFor({ kind: "achievement", code }, toCalendarDate(now), refId);
  // Explicit owner so the bonus also lands on the service-role (MCP) path.
  await repos.gamification.record([event], ownerId);
  return event.points;
}
