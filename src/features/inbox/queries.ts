import "server-only";
import type { Repositories } from "@/lib/domain/ports";
import type { Locale } from "@/lib/i18n/dictionary";
import { formatInboxTime, isRecentInboxItem } from "./format-time";
import type { InboxQueue } from "./types";

/**
 * Loads the pending inbox queue for the signed-in owner: only `pending` rows
 * (triaged/archived items already left), newest first, with stable time labels
 * and area names in the active locale.
 */
export async function loadInboxQueue(
  repos: Repositories,
  now: Date,
  locale: Locale,
): Promise<InboxQueue> {
  const [recorded, areas] = await Promise.all([repos.inbox.list(), repos.areas.list()]);

  const queueAreas = areas
    .map((area) => ({
      id: area.id,
      slug: area.slug,
      name: locale === "en-US" ? area.nameEn : area.namePt,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  const areaById = new Map(queueAreas.map((area) => [area.id, area]));

  const items = recorded
    .filter((item) => item.status === "pending")
    .sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id),
    )
    .map((item) => {
      const area = item.areaId ? areaById.get(item.areaId) : undefined;
      return {
        id: item.id,
        rawText: item.rawText,
        createdAtLabel: formatInboxTime(item.createdAt, now, locale),
        recent: isRecentInboxItem(item.createdAt, now),
        areaSlug: area?.slug ?? null,
        areaName: area?.name ?? null,
      };
    });

  return { items, areas: queueAreas };
}
