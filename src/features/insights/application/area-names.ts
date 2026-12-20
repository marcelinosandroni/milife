import type { AreaBalance } from "@/lib/domain/insights";
import type { Locale } from "@/lib/i18n/dictionary";

/** Only what the balance card needs to name an area in the visitor's language. */
export interface InsightsAreaName {
  id: string;
  namePt: string;
  nameEn: string;
}

/**
 * Names of the heaviest areas in share order. Unknown ids are skipped so a
 * deleted area never renders `undefined`; the caller falls back to generic copy.
 */
export function balanceTopAreaNames(
  balance: AreaBalance,
  areas: readonly InsightsAreaName[],
  locale: Locale,
): string[] {
  const byId = new Map(areas.map((area) => [area.id, area]));
  const names: string[] = [];
  for (const share of balance.top) {
    const area = byId.get(share.areaId);
    if (!area) continue;
    names.push(locale === "en-US" ? area.nameEn : area.namePt);
  }
  return names;
}
