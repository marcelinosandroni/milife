import { Brain, Sparkles } from "lucide-react";
import Link from "next/link";

import type { PersonaOutput } from "@/lib/ai/provider";
import type { TranslationKey } from "@/lib/i18n/dictionary";

export interface DiagnosticCardProps {
  diagnostic: PersonaOutput;
  translate: (key: TranslationKey) => string;
}

/**
 * Assistant diagnosis block (Stitch 01): the day's bottleneck in one
 * headline, grounded evidence chips, and the next action. All copy comes from
 * the AI output — the view never invents a sentence.
 */
export function DiagnosticCard({ diagnostic, translate }: DiagnosticCardProps) {
  return (
    <section
      data-testid="today-diagnostic"
      aria-labelledby="today-diagnostic-heading"
      className="relative overflow-hidden rounded-lg border border-border-subtle bg-surface-raised p-4 md:p-6"
    >
      <p className="flex items-center gap-2 font-mono text-label-mono uppercase text-text-secondary">
        <Brain aria-hidden="true" className="h-4 w-4 text-primary-container" />
        {translate("today.assistantDiagnosis")}
      </p>

      <h2
        id="today-diagnostic-heading"
        data-testid="today-diagnostic-headline"
        className="mt-2 text-headline-sm font-semibold text-text-primary md:text-headline-md"
      >
        {diagnostic.headline}
      </h2>

      <p className="mt-1.5 max-w-[68ch] text-body-sm text-text-secondary md:text-body-md">
        {diagnostic.diagnosis}
      </p>

      {diagnostic.evidence.length > 0 ? (
        <div className="mt-3">
          <p className="font-mono text-label-mono uppercase text-text-secondary">
            {translate("today.evidence")}
          </p>
          <ul
            data-testid="today-diagnostic-evidence"
            className="mt-1.5 flex flex-wrap gap-1.5"
          >
            {diagnostic.evidence.map((item) => (
              <li
                key={item}
                className="rounded-full border border-border-subtle bg-surface-base px-2.5 py-1 font-mono text-code-inline text-text-secondary"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link
          href="/ia"
          data-testid="today-diagnostic-action"
          className="btn-primary min-h-11 px-4 text-body-sm"
        >
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          {diagnostic.action}
        </Link>
        <Link href="/ia" className="btn-ghost min-h-11 px-3">
          {translate("today.assistantRespond")}
        </Link>
      </div>
    </section>
  );
}
