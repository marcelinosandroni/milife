import type { AchievementCode } from "@/lib/domain/gamification";
import { type Locale, t } from "@/lib/i18n/dictionary";

/** Localized name of an achievement code. */
export function achievementLabel(locale: Locale, code: AchievementCode): string {
  return t(locale, `achievement.${code}`);
}
