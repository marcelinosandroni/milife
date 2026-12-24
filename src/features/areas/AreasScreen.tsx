import { type TranslationKey, t } from "@/lib/i18n/dictionary";
import { AreaCard } from "./AreaCard";
import { AreaHierarchy } from "./AreaHierarchy";
import { loadAreasPageData } from "./areas-data";

/**
 * Screen 05 — Áreas da Vida. Async Server Component: loads the owner's data
 * inside Suspense (see `page.tsx`) and renders the Stitch grid: page header
 * (eyebrow + title) and the 6 pillar cards (2 columns on desktop, 1 on mobile).
 */
export async function AreasScreen() {
  const { locale, cards, groups } = await loadAreasPageData();
  const translate = (key: TranslationKey) => t(locale, key);

  return (
    <section
      data-areas-page=""
      aria-labelledby="areas-heading"
      className="flex flex-col gap-4 md:gap-6"
    >
      <div className="flex flex-col gap-1">
        <p className="hidden font-mono text-label-mono uppercase text-text-secondary md:block">
          {translate("areas.eyebrow")}
        </p>
        <p className="font-mono text-label-mono uppercase text-text-secondary md:hidden">
          {translate("areas.eyebrowMobile")}
        </p>
        <h1
          id="areas-heading"
          className="text-headline-md font-semibold text-text-primary"
        >
          {translate("areas.heading")}
        </h1>
      </div>

      {cards.length === 0 ? (
        <p
          data-areas-empty=""
          className="rounded-lg border border-border-subtle bg-surface-raised px-4 py-6 text-body-sm text-text-secondary"
        >
          {translate("areas.empty")}
        </p>
      ) : (
        <div
          data-areas-grid=""
          className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2 lg:gap-6"
        >
          {cards.map((card) => (
            <AreaCard key={card.id} card={card} translate={translate} />
          ))}
        </div>
      )}

      <AreaHierarchy locale={locale} groups={groups} />
    </section>
  );
}
