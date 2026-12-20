import type { WeekConsistency } from "@/lib/domain/insights";
import type { TranslationKey } from "@/lib/i18n/dictionary";

export interface TodayConsistencyProps {
  consistency: WeekConsistency;
  translate: (key: TranslationKey) => string;
}

/**
 * Week consistency metric (Stitch 01): big percentage, a progress bar sized by
 * the same number and the delivered/total commitments caption underneath.
 */
export function TodayConsistency({ consistency, translate }: TodayConsistencyProps) {
  const percent = consistency.percent;
  const hasCommitments = consistency.commitments > 0;

  return (
    <section
      data-testid="today-consistency"
      aria-labelledby="today-consistency-heading"
      className="flex h-full flex-col justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="today-consistency-heading"
          className="text-headline-sm font-semibold text-text-primary"
        >
          {translate("today.consistencyTitle")}
        </h2>
        <span className="font-mono text-label-mono uppercase text-text-secondary">
          {translate("today.title")}
        </span>
      </div>

      <div className="flex items-end gap-3">
        <p
          data-testid="today-consistency-percent"
          className="text-metric-stat font-semibold leading-none text-primary-container"
        >
          {percent}%
        </p>
        <p className="pb-1 text-body-sm text-text-secondary">
          {consistency.delivered} {translate("today.consistencyOf")}{" "}
          {consistency.commitments}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label={translate("today.consistencyTitle")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full overflow-hidden rounded-full bg-surface-container"
      >
        <div
          className="h-full rounded-full bg-primary-container"
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>

      <p className="text-body-sm text-text-secondary">
        {hasCommitments
          ? translate("today.consistencyNote")
          : translate("today.consistencyEmpty")}
      </p>
    </section>
  );
}
