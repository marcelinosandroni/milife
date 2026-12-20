"use client";

import {
  AlertTriangle,
  Brain,
  Lightbulb,
  type LucideIcon,
  Scale,
  Zap,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BALANCE_ALERT_THRESHOLD, type Insights } from "@/lib/domain/insights";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { Badge, cn } from "@/shared/ui";
import { balanceTopAreaNames, type InsightsAreaName } from "../application/area-names";
import {
  buildInsightDiagnosis,
  type InsightDiagnosisItem,
  type InsightSeverity,
  severityOf,
} from "../application/diagnosis";
import { ProcrastinationMeter, RatioRing, SplitBar } from "./insight-glyphs";
import { RefreshAnalysisButton } from "./RefreshAnalysisButton";

export interface InsightsScreenProps {
  insights: Insights;
  areas: readonly InsightsAreaName[];
}

type InsightCardId = "procrastination" | "focus" | "idea-conversion" | "balance";

/** Replaces `{name}` placeholders from the locale template. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

function diagnosisValues(
  item: InsightDiagnosisItem,
  insights: Insights,
  topAreaLabel: string,
): Record<string, string | number> {
  switch (item.metric) {
    case "procrastination":
      return {
        ratio: insights.labels.procrastination,
        completed: insights.procrastination.completed,
        postponements: insights.procrastination.postponements,
      };
    case "focus":
      return {
        focus: insights.labels.focus,
        consistency: insights.labels.consistency,
      };
    case "ideaConversion":
      return {
        converted: insights.ideaConversion.converted,
        total: insights.ideaConversion.total,
        rate: insights.labels.ideaConversion,
        incubating: insights.ideaConversion.incubating,
      };
    case "balance":
      return {
        topNames: topAreaLabel,
        topPercent: insights.balance.topPercent,
        restPercent: insights.balance.restPercent,
      };
    case "habits":
      return { done: insights.habits.done, total: insights.habits.total };
  }
}

interface InsightCardProps {
  id: InsightCardId;
  icon: LucideIcon;
  eyebrow: string;
  metric: string;
  headline: string;
  body: string;
  recommendation: string;
  cta: { href: string; label: string };
  severity: InsightSeverity;
  chart: ReactNode;
}

function InsightCard({
  id,
  icon: Icon,
  eyebrow,
  metric,
  headline,
  body,
  recommendation,
  cta,
  severity,
  chart,
}: InsightCardProps) {
  const t = useT();
  const attention = severity === "attention";

  return (
    <article
      data-testid={`insight-card-${id}`}
      data-insight-card={id}
      className="card flex flex-col gap-4 p-5 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "grid h-8 w-8 shrink-0 place-items-center rounded-md",
              attention
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface-container text-secondary",
            )}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
          </span>
          <span className="label-mono">{eyebrow}</span>
        </div>
        <Badge
          variant={attention ? "accent" : "live"}
          data-testid={`insight-badge-${id}`}
        >
          {attention ? t("insights.severityAttention") : t("insights.severityStable")}
        </Badge>
      </div>

      <div className="flex items-end justify-between gap-4">
        <p
          data-testid={`insight-metric-${id}`}
          className="font-editorial text-metric-stat-mobile text-text-primary md:text-metric-stat"
        >
          {metric}
        </p>
        {chart}
      </div>

      <div className="flex flex-col gap-1.5">
        <h2 className="text-headline-sm text-text-primary">{headline}</h2>
        <p className="text-body-sm text-text-secondary">{body}</p>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
        <p className="min-w-0 flex-1 text-body-sm text-text-muted">{recommendation}</p>
        <Link
          href={cta.href}
          data-testid={`insight-cta-${id}`}
          className="tap-target label-mono shrink-0 rounded-sm px-1 text-primary transition-colors hover:text-primary-hover"
        >
          {cta.label}
        </Link>
      </div>
    </article>
  );
}

export function InsightsScreen({ insights, areas }: InsightsScreenProps) {
  const t = useT();
  const locale = useLocale();
  const diagnosis = buildInsightDiagnosis(insights);

  const topAreaNames = balanceTopAreaNames(insights.balance, areas, locale);
  const topAreaLabel =
    topAreaNames.length > 0 ? topAreaNames.join(" & ") : t("insights.fallbackAreas");

  const hasCompleted = insights.procrastination.completed > 0;
  const hasCommitments = insights.consistency.commitments > 0;
  const hasIdeas = insights.ideaConversion.total > 0;
  const hasBalance = insights.balance.total > 0 && topAreaNames.length > 0;

  const procrastinationSeverity = severityOf(diagnosis, "procrastination");
  const focusSeverity = severityOf(diagnosis, "focus");
  const ideaSeverity = severityOf(diagnosis, "ideaConversion");
  const balanceSeverity = severityOf(diagnosis, "balance");

  return (
    <div className="flex flex-col gap-6 md:gap-8" data-screen="insights">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="label-mono">{t("insights.eyebrow")}</p>
          <h1 className="mt-2 font-editorial text-headline-lg text-text-primary md:text-display-hero-mobile">
            {t("insights.pageTitle")}
          </h1>
        </div>
        <RefreshAnalysisButton />
      </header>

      <section
        aria-label={t("insights.cardsLabel")}
        className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5"
      >
        <InsightCard
          id="procrastination"
          icon={AlertTriangle}
          eyebrow={t("insights.procrastination.eyebrow")}
          metric={insights.labels.procrastination}
          severity={procrastinationSeverity}
          chart={<ProcrastinationMeter ratio={insights.procrastination.ratio} />}
          headline={
            hasCompleted
              ? fill(t("insights.procrastination.headline"), {
                  postponements: insights.procrastination.postponements,
                  completed: insights.procrastination.completed,
                })
              : fill(t("insights.procrastination.headlineEmpty"), {
                  windowDays: insights.windowDays,
                })
          }
          body={
            hasCompleted
              ? fill(t("insights.procrastination.body"), {
                  ratio: insights.labels.procrastination,
                })
              : t("insights.procrastination.bodyEmpty")
          }
          recommendation={
            procrastinationSeverity === "attention"
              ? t("insights.procrastination.recommendAttention")
              : t("insights.procrastination.recommendOk")
          }
          cta={{ href: "/tarefas", label: t("insights.procrastination.cta") }}
        />

        <InsightCard
          id="focus"
          icon={Zap}
          eyebrow={t("insights.focus.eyebrow")}
          metric={insights.labels.focus}
          severity={focusSeverity}
          chart={
            <RatioRing
              percent={insights.consistency.percent}
              tone="primary"
              testId="insight-chart-focus"
            />
          }
          headline={fill(t("insights.focus.headline"), {
            consistency: insights.labels.consistency,
          })}
          body={
            hasCommitments
              ? fill(t("insights.focus.body"), {
                  delivered: insights.consistency.delivered,
                  commitments: insights.consistency.commitments,
                })
              : t("insights.focus.bodyEmpty")
          }
          recommendation={
            focusSeverity === "attention"
              ? t("insights.focus.recommendAttention")
              : fill(t("insights.focus.recommendOk"), { focus: insights.labels.focus })
          }
          cta={{ href: "/revisao", label: t("insights.focus.cta") }}
        />

        <InsightCard
          id="idea-conversion"
          icon={Lightbulb}
          eyebrow={t("insights.ideaConversion.eyebrow")}
          metric={insights.labels.ideaConversion}
          severity={ideaSeverity}
          chart={
            <RatioRing
              percent={insights.ideaConversion.rate}
              tone="secondary"
              testId="insight-chart-idea-conversion"
            />
          }
          headline={
            hasIdeas
              ? ideaSeverity === "attention"
                ? t("insights.ideaConversion.headlineAttention")
                : t("insights.ideaConversion.headlineStable")
              : t("insights.ideaConversion.headlineEmpty")
          }
          body={
            hasIdeas
              ? fill(t("insights.ideaConversion.body"), {
                  converted: insights.ideaConversion.converted,
                  total: insights.ideaConversion.total,
                  incubating: insights.ideaConversion.incubating,
                })
              : t("insights.ideaConversion.bodyEmpty")
          }
          recommendation={
            ideaSeverity === "attention"
              ? t("insights.ideaConversion.recommendAttention")
              : t("insights.ideaConversion.recommendOk")
          }
          cta={{ href: "/ideias", label: t("insights.ideaConversion.cta") }}
        />

        <InsightCard
          id="balance"
          icon={Scale}
          eyebrow={t("insights.balance.eyebrow")}
          metric={insights.labels.balance}
          severity={balanceSeverity}
          chart={
            <SplitBar
              topPercent={insights.balance.topPercent}
              restPercent={insights.balance.restPercent}
            />
          }
          headline={
            hasBalance
              ? fill(t("insights.balance.headline"), {
                  topNames: topAreaLabel,
                  topPercent: insights.balance.topPercent,
                })
              : t("insights.balance.headlineEmpty")
          }
          body={
            hasBalance
              ? fill(t("insights.balance.body"), {
                  topN: insights.balance.topN,
                  topPercent: insights.balance.topPercent,
                  restPercent: insights.balance.restPercent,
                  windowDays: insights.windowDays,
                })
              : t("insights.balance.bodyEmpty")
          }
          recommendation={
            balanceSeverity === "attention"
              ? fill(t("insights.balance.alertAttention"), {
                  threshold: BALANCE_ALERT_THRESHOLD,
                  topNames: topAreaLabel,
                })
              : t("insights.balance.alertOk")
          }
          cta={{ href: "/areas", label: t("insights.balance.cta") }}
        />
      </section>

      <section
        aria-labelledby="insights-diagnosis-title"
        data-testid="insights-diagnosis"
        className="card flex flex-col gap-4 border-border-prominent bg-surface-container-low p-5 md:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-secondary-container text-on-secondary-container"
            >
              <Brain aria-hidden="true" className="h-4 w-4" />
            </span>
            <div>
              <p className="label-mono">{t("insights.diagnosis.eyebrow")}</p>
              <h2
                id="insights-diagnosis-title"
                className="mt-1 font-editorial text-headline-md text-text-primary"
              >
                {fill(t("insights.diagnosis.title"), { windowDays: insights.windowDays })}
              </h2>
              <p
                data-testid="insights-diagnosis-summary"
                className="mt-1 text-body-sm text-text-secondary"
              >
                {diagnosis.level === "attention"
                  ? fill(t("insights.diagnosis.summaryAttention"), {
                      attentionCount: diagnosis.attentionCount,
                    })
                  : t("insights.diagnosis.summaryStable")}
              </p>
            </div>
          </div>
          <Link
            href="/ia"
            data-testid="insights-diagnosis-cta"
            className="btn-secondary tap-target shrink-0"
          >
            {t("insights.diagnosis.cta")}
          </Link>
        </div>

        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {diagnosis.items.map((item) => (
            <li
              key={item.metric}
              data-testid={`diagnosis-${item.metric}`}
              data-severity={item.severity}
              className="flex items-start gap-2.5 rounded-md bg-surface-raised px-3 py-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full",
                  item.severity === "attention" ? "bg-primary-container" : "bg-secondary",
                )}
              />
              <p className="text-body-sm text-text-primary">
                {fill(
                  t(`insights.diagnosis.${item.code}` as TranslationKey),
                  diagnosisValues(item, insights, topAreaLabel),
                )}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
