"use client";

import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Brain,
  Check,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import {
  nextReviewStep,
  REVIEW_STEP_COUNT,
  REVIEW_STEPS,
  type ReviewStatus,
  type ReviewStep,
  reviewStepIndex,
} from "@/lib/domain/reviews";
import { useLocale, useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { Badge, Button, Card, cn, Input } from "@/shared/ui";
import { completeReview, saveReviewDraft } from "../actions";
import {
  areaDisplayName,
  auditTextFromApiResponse,
  formatCompletedDate,
  formatMessage,
  formatWeekRange,
  keyedAuditBlocks,
  matchAdvanceArea,
  missingDraftSteps,
  type ReviewDraftShape,
  type ReviewScreenData,
} from "../view-model";

const STEP_LABEL_KEY: Record<ReviewStep, TranslationKey> = {
  advances: "review.step.advances",
  blockers: "review.step.blockers",
  drops: "review.step.drops",
  nextWeek: "review.step.nextWeek",
};

const STEP_ICON: Record<ReviewStep, typeof TrendingUp> = {
  advances: TrendingUp,
  blockers: Ban,
  drops: Trash2,
  nextWeek: ArrowRight,
};

const STEP_HEADING_KEY: Record<ReviewStep, TranslationKey> = {
  advances: "review.advances.heading",
  blockers: "review.blockers.heading",
  drops: "review.drops.heading",
  nextWeek: "review.nextWeek.heading",
};

type SaveState = "idle" | "saved" | "error";

function AuditBody({ text }: { text: string }) {
  const blocks = keyedAuditBlocks(text);
  return (
    <div data-testid="ai-audit-text" className="flex flex-col gap-3">
      {blocks.map((block) =>
        block.kind === "list" ? (
          <ul
            key={block.key}
            className="flex list-disc flex-col gap-1.5 pl-5 text-body-sm text-text-secondary marker:text-primary"
          >
            {block.lines.map((line) => (
              <li key={line.key}>{line.text}</li>
            ))}
          </ul>
        ) : (
          <p
            key={block.key}
            className={
              block.primary
                ? "text-body-md font-medium text-text-primary"
                : "whitespace-pre-line text-body-sm text-text-secondary"
            }
          >
            {block.lines.map((line) => line.text).join("\n")}
          </p>
        ),
      )}
    </div>
  );
}

/** Loading skeleton while the signed-in server component loads the week. */
export function ReviewSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-12" aria-hidden="true">
      <div className="card h-96 animate-pulse lg:col-span-8" />
      <div className="card h-72 animate-pulse lg:col-span-4" />
    </div>
  );
}

/**
 * Weekly review wizard (Stitch screen 08): four ordered steps, a draft that is
 * persisted through the `saveReviewDraft` Server Action on every step change,
 * an AI audit panel backed by `/api/ai/review-audit`, and completion through
 * `completeReview` (freezes the review and awards XP).
 */
export function ReviewWizard({ initial }: { initial: ReviewScreenData }) {
  const t = useT();
  const locale = useLocale();

  const [stepIndex, setStepIndex] = useState(0);
  const [draft, setDraft] = useState<ReviewDraftShape>(() => ({
    advances: [...initial.advances],
    blockers: initial.blockers,
    drops: initial.drops,
    nextWeek: initial.nextWeek,
    aiAudit: initial.aiAudit,
  }));
  const [status, setStatus] = useState<ReviewStatus>(initial.status);
  const [completedOn] = useState(initial.completedOn);
  const [xpAwarded, setXpAwarded] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saving, setSaving] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [advanceInput, setAdvanceInput] = useState("");

  const isDone = status === "done";
  const busy = saving || completing || auditing;
  const step: ReviewStep = REVIEW_STEPS[stepIndex] ?? "advances";
  const missing = missingDraftSteps(draft);
  const nextStep = nextReviewStep(step);

  function updateDraft(patch: Partial<ReviewDraftShape>) {
    setDraft((current) => ({ ...current, ...patch }));
    setError(null);
    if (!isDone) setSaveState("idle");
  }

  async function persistDraft(snapshot: ReviewDraftShape): Promise<boolean> {
    setSaving(true);
    setError(null);
    try {
      const result = await saveReviewDraft({
        weekStart: initial.weekStart,
        advances: snapshot.advances,
        blockers: snapshot.blockers,
        drops: snapshot.drops,
        nextWeek: snapshot.nextWeek,
        aiAudit: snapshot.aiAudit,
      });
      if (!result.ok) {
        setSaveState("error");
        setError(t("review.saveFailed"));
        return false;
      }
      setSaveState("saved");
      return true;
    } catch {
      setSaveState("error");
      setError(t("review.saveFailed"));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function goToStep(index: number) {
    if (index < 0 || index >= REVIEW_STEP_COUNT || index === stepIndex || busy) return;
    if (isDone) {
      setStepIndex(index);
      return;
    }
    const saved = await persistDraft(draft);
    if (!saved) return;
    setError(null);
    setStepIndex(index);
  }

  async function saveOnly() {
    if (busy || isDone) return;
    await persistDraft(draft);
  }

  async function handleNext() {
    if (!nextStep) return;
    await goToStep(reviewStepIndex(nextStep));
  }

  async function handleComplete() {
    if (busy || isDone) return;
    const snapshot = draft;
    const saved = await persistDraft(snapshot);
    if (!saved) return;

    const missingSteps = missingDraftSteps(snapshot);
    const firstMissing = missingSteps[0];
    if (firstMissing) {
      setError(
        formatMessage(t("review.incomplete"), {
          steps: missingSteps.map((item) => t(STEP_LABEL_KEY[item])).join(", "),
        }),
      );
      setStepIndex(reviewStepIndex(firstMissing));
      return;
    }

    setCompleting(true);
    setError(null);
    try {
      const result = await completeReview({ weekStart: initial.weekStart });
      if (!result.ok) {
        setError(t("review.completeFailed"));
        return;
      }
      setStatus(result.data.status);
      setXpAwarded(result.data.xp);
      setSaveState("idle");
    } catch {
      setError(t("review.completeFailed"));
    } finally {
      setCompleting(false);
    }
  }

  async function handleAudit() {
    if (busy || isDone) return;
    setAuditError(null);
    const snapshot = draft;
    const saved = await persistDraft(snapshot);
    if (!saved) return;

    setAuditing(true);
    try {
      const response = await fetch("/api/ai/review-audit", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ weekStart: initial.weekStart, locale }),
      });
      if (!response.ok) {
        setAuditError(t("review.audit.failed"));
        return;
      }
      const payload: unknown = await response.json();
      const text = auditTextFromApiResponse(payload);
      if (!text) {
        setAuditError(t("review.audit.failed"));
        return;
      }
      const nextDraft: ReviewDraftShape = { ...snapshot, aiAudit: text };
      setDraft(nextDraft);
      if (response.headers.get("x-ai-audit-persisted") === "true") {
        setSaveState("saved");
      } else {
        const fallback = await saveReviewDraft({
          weekStart: initial.weekStart,
          advances: nextDraft.advances,
          blockers: nextDraft.blockers,
          drops: nextDraft.drops,
          nextWeek: nextDraft.nextWeek,
          aiAudit: nextDraft.aiAudit,
        });
        if (!fallback.ok) {
          setSaveState("error");
          setAuditError(t("review.saveFailed"));
        } else {
          setSaveState("saved");
        }
      }
    } catch {
      setAuditError(t("review.audit.failed"));
    } finally {
      setAuditing(false);
    }
  }

  function handleAddAdvance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isDone || busy) return;
    const text = advanceInput.trim();
    if (text.length === 0) return;
    if (draft.advances.length >= 50) {
      setError(t("review.advances.limit"));
      return;
    }
    updateDraft({ advances: [...draft.advances, text.slice(0, 500)] });
    setAdvanceInput("");
  }

  function handleRemoveAdvance(index: number) {
    if (isDone || busy) return;
    updateDraft({
      advances: draft.advances.filter((_, itemIndex) => itemIndex !== index),
    });
  }

  const saveIndicator = saving
    ? t("review.saving")
    : saveState === "saved" && !isDone
      ? t("review.saved")
      : "";

  return (
    <div className="grid gap-6 lg:grid-cols-12" data-testid="review-screen">
      <section
        className="flex flex-col gap-5 lg:col-span-8"
        aria-labelledby="review-heading"
      >
        <header className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="label-mono">
                {formatMessage(t("review.weekProtocol"), { week: initial.weekNumber })} ·{" "}
                {formatWeekRange(initial.weekStart, locale)}
              </p>
              <h1 id="review-heading" className="mt-1 text-headline-lg">
                {t("review.title")}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Badge data-testid="review-status" variant={isDone ? "live" : "outline"}>
                {t(isDone ? "review.status.done" : "review.status.draft")}
              </Badge>
              <span
                data-testid="review-save-state"
                data-state={saving ? "saving" : saveState}
                role="status"
                aria-live="polite"
                className="label-mono text-text-secondary"
              >
                {saveIndicator}
              </span>
              {!isDone ? (
                <Button
                  data-testid="complete-review"
                  onClick={() => {
                    void handleComplete();
                  }}
                  disabled={busy}
                >
                  {completing ? t("review.completing") : t("review.finish")}
                </Button>
              ) : null}
            </div>
          </div>

          {isDone ? (
            <div
              data-testid="review-complete-banner"
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-lg border border-primary-container/40 bg-primary-container/10 px-4 py-3"
            >
              <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
              <span className="text-body-md text-text-primary">
                {xpAwarded !== null
                  ? formatMessage(t("review.completed"), { xp: xpAwarded })
                  : completedOn
                    ? formatMessage(t("review.completedOn"), {
                        date: formatCompletedDate(completedOn, locale),
                      })
                    : t("review.status.done")}
              </span>
            </div>
          ) : null}

          {error ? (
            <p
              role="alert"
              data-testid="review-error"
              className="text-body-sm text-error"
            >
              {error}
            </p>
          ) : null}
        </header>

        <nav
          aria-label={t("review.stepsNav")}
          className="hidden gap-4 lg:grid lg:grid-cols-4"
          data-testid="review-stepper"
        >
          {REVIEW_STEPS.map((item, index) => {
            const active = index === stepIndex;
            const Icon = STEP_ICON[item];
            return (
              <button
                key={item}
                type="button"
                data-testid={`review-step-${item}`}
                onClick={() => {
                  void goToStep(index);
                }}
                disabled={busy || active}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg border bg-surface-raised p-4 text-left transition-colors",
                  active
                    ? "border-primary-container text-text-primary"
                    : "border-border-subtle text-text-secondary hover:border-border-prominent hover:text-text-primary",
                )}
              >
                <span className="flex min-w-0 flex-col">
                  <span
                    className={cn(
                      "label-mono uppercase",
                      active ? "text-primary-container" : "text-text-secondary",
                    )}
                  >
                    {active
                      ? formatMessage(t("review.stepBadgeActive"), { n: index + 1 })
                      : formatMessage(t("review.stepBadge"), { n: index + 1 })}
                  </span>
                  <span className="mt-0.5 text-headline-sm">
                    {t(STEP_LABEL_KEY[item])}
                  </span>
                </span>
                <Icon
                  aria-hidden="true"
                  className={cn(
                    "h-5 w-5 shrink-0",
                    active ? "text-primary-container" : "text-text-secondary",
                  )}
                />
              </button>
            );
          })}
        </nav>

        <Card className="flex flex-col gap-5" aria-busy={busy}>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="label-mono">
                {formatMessage(t("review.eyebrow"), {
                  current: stepIndex + 1,
                  total: REVIEW_STEP_COUNT,
                })}
              </p>
              <span className="label-mono text-primary">{t(STEP_LABEL_KEY[step])}</span>
            </div>
            <div
              className="flex gap-2 lg:hidden"
              role="progressbar"
              aria-label={t("review.progress")}
              aria-valuemin={1}
              aria-valuemax={REVIEW_STEP_COUNT}
              aria-valuenow={stepIndex + 1}
              aria-valuetext={formatMessage(t("review.eyebrow"), {
                current: stepIndex + 1,
                total: REVIEW_STEP_COUNT,
              })}
            >
              {REVIEW_STEPS.map((item, index) => (
                <span
                  key={item}
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 flex-1 rounded-full transition-colors",
                    index === stepIndex
                      ? "bg-primary"
                      : missing.includes(item)
                        ? "bg-surface-container-high"
                        : "bg-primary/50",
                  )}
                />
              ))}
            </div>
          </div>

          {step === "advances" ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-headline-md">{t(STEP_HEADING_KEY.advances)}</h2>
                <Badge variant="outline" data-testid="review-deliveries">
                  {formatMessage(t("review.advances.deliveries"), {
                    count: initial.evidence.count,
                  })}
                </Badge>
              </div>

              {draft.advances.length === 0 ? (
                <p
                  data-testid="advances-empty"
                  className="rounded-lg border border-dashed border-border-subtle px-4 py-6 text-body-sm text-text-secondary"
                >
                  {t("review.advances.none")}
                </p>
              ) : (
                <ol data-testid="advance-list" className="flex flex-col gap-2">
                  {draft.advances.map((item, index) => {
                    const area = matchAdvanceArea(
                      item,
                      initial.evidence.items,
                      initial.areas,
                    );
                    return (
                      <li
                        key={item}
                        data-testid="advance-item"
                        className="flex items-start gap-3 rounded-lg border border-border-subtle bg-surface-base px-3 py-3"
                      >
                        <span
                          aria-hidden="true"
                          className="label-mono mt-0.5 text-primary"
                        >
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <p className="text-body-md text-text-primary">{item}</p>
                          {area ? (
                            <span className="chip w-fit">
                              {areaDisplayName(area, locale)}
                            </span>
                          ) : null}
                        </div>
                        {!isDone ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveAdvance(index)}
                            aria-label={formatMessage(t("review.advances.remove"), {
                              text: item,
                            })}
                            disabled={busy}
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-text-secondary transition-colors hover:text-primary disabled:opacity-50"
                          >
                            <X aria-hidden="true" className="h-4 w-4" />
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}

              {!isDone ? (
                <form
                  onSubmit={handleAddAdvance}
                  className="flex flex-col gap-2 sm:flex-row sm:items-end"
                >
                  <div className="flex flex-1 flex-col gap-1.5">
                    <label htmlFor="advance-input" className="field-label">
                      {t("review.advances.addLabel")}
                    </label>
                    <Input
                      id="advance-input"
                      data-testid="advance-input"
                      value={advanceInput}
                      onChange={(event) => setAdvanceInput(event.target.value)}
                      placeholder={t("review.advances.addPlaceholder")}
                      maxLength={500}
                      autoComplete="off"
                      disabled={busy}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="secondary"
                    data-testid="advance-add"
                    disabled={busy || advanceInput.trim().length === 0}
                  >
                    <Plus aria-hidden="true" className="h-4 w-4" />
                    {t("review.advances.add")}
                  </Button>
                </form>
              ) : null}
            </div>
          ) : null}

          {step === "blockers" ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-headline-md">{t(STEP_HEADING_KEY.blockers)}</h2>
              <p className="text-body-sm text-text-secondary">
                {t("review.blockers.help")}
              </p>
              <label htmlFor="review-blockers" className="sr-only">
                {t(STEP_HEADING_KEY.blockers)}
              </label>
              <textarea
                id="review-blockers"
                data-testid="blockers-input"
                className={cn(
                  "field min-h-44 resize-y text-body-md leading-relaxed",
                  isDone && "opacity-80",
                )}
                value={draft.blockers}
                onChange={(event) => updateDraft({ blockers: event.target.value })}
                placeholder={t("review.blockers.placeholder")}
                maxLength={5000}
                readOnly={isDone}
              />
            </div>
          ) : null}

          {step === "drops" ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-headline-md">{t(STEP_HEADING_KEY.drops)}</h2>
              <p className="text-body-sm text-text-secondary">{t("review.drops.help")}</p>
              <label htmlFor="review-drops" className="sr-only">
                {t(STEP_HEADING_KEY.drops)}
              </label>
              <textarea
                id="review-drops"
                data-testid="drops-input"
                className={cn(
                  "field min-h-44 resize-y text-body-md leading-relaxed",
                  isDone && "opacity-80",
                )}
                value={draft.drops}
                onChange={(event) => updateDraft({ drops: event.target.value })}
                placeholder={t("review.drops.placeholder")}
                maxLength={5000}
                readOnly={isDone}
              />
            </div>
          ) : null}

          {step === "nextWeek" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-headline-md">{t(STEP_HEADING_KEY.nextWeek)}</h2>
                <Badge variant="accent">
                  {formatMessage(t("review.nextWeek.reward"), { xp: initial.xpReward })}
                </Badge>
              </div>
              <p className="text-body-sm text-text-secondary">
                {t("review.nextWeek.help")}
              </p>
              <label htmlFor="review-next-week" className="sr-only">
                {t(STEP_HEADING_KEY.nextWeek)}
              </label>
              <textarea
                id="review-next-week"
                data-testid="next-week-input"
                className={cn(
                  "field min-h-44 resize-y text-body-md leading-relaxed",
                  isDone && "opacity-80",
                )}
                value={draft.nextWeek}
                onChange={(event) => updateDraft({ nextWeek: event.target.value })}
                placeholder={t("review.nextWeek.placeholder")}
                maxLength={5000}
                readOnly={isDone}
              />
            </div>
          ) : null}

          <div className="mt-1 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
            <Button
              variant="ghost"
              data-testid="review-back"
              onClick={() => {
                void goToStep(stepIndex - 1);
              }}
              disabled={stepIndex === 0 || busy}
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              {t("review.back")}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {!isDone ? (
                <Button
                  variant="secondary"
                  data-testid="save-draft"
                  onClick={() => {
                    void saveOnly();
                  }}
                  disabled={busy}
                >
                  {t("review.saveDraft")}
                </Button>
              ) : null}
              {nextStep ? (
                <Button
                  data-testid="review-next"
                  onClick={() => {
                    void handleNext();
                  }}
                  disabled={busy}
                >
                  {formatMessage(t("review.nextStep"), {
                    step: t(STEP_LABEL_KEY[nextStep]),
                  })}
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  data-testid="review-next"
                  onClick={() => {
                    void handleComplete();
                  }}
                  disabled={busy || isDone}
                >
                  {completing
                    ? t("review.completing")
                    : isDone
                      ? t("review.status.done")
                      : t("review.finish")}
                </Button>
              )}
            </div>
          </div>
        </Card>
      </section>

      <aside className="lg:col-span-4" aria-labelledby="ai-audit-heading">
        <Card
          className="flex flex-col gap-4 p-5 lg:sticky lg:top-24"
          data-testid="ai-audit"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary-container text-on-secondary-container"
            >
              <Brain className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="label-mono text-primary">{t("review.audit.eyebrow")}</p>
              <h2 id="ai-audit-heading" className="text-headline-sm">
                {t("review.audit.title")}
              </h2>
            </div>
          </div>

          {draft.aiAudit ? (
            <AuditBody text={draft.aiAudit} />
          ) : (
            <p className="text-body-sm text-text-secondary">{t("review.audit.empty")}</p>
          )}

          {auditError ? (
            <p
              role="alert"
              data-testid="review-audit-error"
              className="text-body-sm text-error"
            >
              {auditError}
            </p>
          ) : null}

          {!isDone ? (
            <Button
              variant={draft.aiAudit ? "secondary" : "primary"}
              data-testid="review-audit-button"
              onClick={() => {
                void handleAudit();
              }}
              disabled={busy}
              className="w-full"
            >
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              {auditing
                ? t("review.audit.generating")
                : draft.aiAudit
                  ? t("review.audit.regenerate")
                  : t("review.audit.generate")}
            </Button>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-border-subtle pt-4">
            <p className="label-mono">{t("review.audit.facts")}</p>
            <ul className="flex flex-col gap-1.5 text-body-sm text-text-secondary">
              <li className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-primary"
                />
                {formatMessage(t("review.audit.deliveries"), {
                  count: initial.facts.deliveries,
                })}
              </li>
              <li className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-primary"
                />
                {formatMessage(t("review.audit.postponed"), {
                  count: initial.facts.postponed,
                })}
              </li>
              <li className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-primary"
                />
                {formatMessage(t("review.audit.incubating"), {
                  count: initial.facts.incubating,
                })}
              </li>
            </ul>
          </div>
        </Card>
      </aside>
    </div>
  );
}
