"use client";

import { Terminal } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { capture } from "@/features/capture/actions";
import { useShellState } from "@/features/shell/shell-context";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import { EmptyState } from "@/shared/ui/empty-state";
import { Input } from "@/shared/ui/input";
import { triage } from "./actions";
import { InboxItemCard } from "./InboxItemCard";
import type { TriageTarget } from "./schema";
import type { InboxQueueArea, InboxQueueItem } from "./types";

export interface InboxScreenProps {
  initialItems: InboxQueueItem[];
  areas: InboxQueueArea[];
  /** Long date for the desktop eyebrow, e.g. `20 de dezembro de 2026`. */
  dateLabel: string;
}

const TRIAGE_DONE_KEYS = {
  task: "inbox.triage.done.task",
  idea: "inbox.triage.done.idea",
  archive: "inbox.triage.done.archive",
} as const;

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * `/inbox` — Stitch screen 02 "Inbox de Captura". One-line capture terminal on
 * top, pending queue below with Tarefa / Ideia / Arquivar triage per row,
 * text filter, empty states and optimistic counters shared with the shell.
 */
export function InboxScreen({ initialItems, areas, dateLabel }: InboxScreenProps) {
  const t = useT();
  const router = useRouter();
  const { adjustInbox } = useShellState();

  const [items, setItems] = useState(initialItems);
  const [captureText, setCaptureText] = useState("");
  const [filter, setFilter] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlightTriage = useRef(new Set<string>());
  const submittingRef = useRef(false);

  useEffect(() => {
    // A refresh for an earlier action must not overwrite a newer optimistic
    // capture/triage while its Server Action is still in flight.
    if (submittingRef.current || inFlightTriage.current.size > 0) return;
    setItems(initialItems);
  }, [initialItems]);

  const count = items.length;
  const chipLabel =
    count === 1 ? t("inbox.pendingChip.one") : `${count} ${t("inbox.pendingChip.many")}`;
  const mobilePending = `${count} ${
    count === 1 ? t("inbox.pendingMobile.one") : t("inbox.pendingMobile.many")
  }`;

  const needle = fold(filter.trim());
  const visibleItems = needle
    ? items.filter((item) => fold(item.rawText).includes(needle))
    : items;

  function resetMessages(): void {
    setStatus(null);
    setError(null);
  }

  async function handleCapture(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const text = captureText.trim();
    if (text.length === 0 || submitting) return;

    resetMessages();
    submittingRef.current = true;
    setSubmitting(true);

    const tempId = `pending-${Date.now()}`;
    const optimistic: InboxQueueItem = {
      id: tempId,
      rawText: text,
      createdAtLabel: t("inbox.time.now"),
      recent: true,
      areaSlug: null,
      areaName: null,
    };
    setItems((current) => [optimistic, ...current]);
    adjustInbox(1);

    const rollback = () => {
      setItems((current) => current.filter((item) => item.id !== tempId));
      adjustInbox(-1);
      setError(t("capture.failed"));
    };

    try {
      const result = await capture({ text });
      if (!result.ok) return rollback();

      const { inboxItemId, draft } = result.data;
      const area = draft.areaSlug
        ? areas.find((candidate) => candidate.slug === draft.areaSlug)
        : undefined;
      setItems((current) =>
        current.map((item) =>
          item.id === tempId
            ? {
                id: inboxItemId,
                rawText: draft.rawText,
                createdAtLabel: t("inbox.time.now"),
                recent: true,
                areaSlug: area?.slug ?? null,
                areaName: area?.name ?? null,
              }
            : item,
        ),
      );
      setCaptureText("");
      setStatus(t("capture.saved"));
      router.refresh();
    } catch {
      rollback();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleTriage(item: InboxQueueItem, target: TriageTarget): Promise<void> {
    if (inFlightTriage.current.has(item.id)) return;
    inFlightTriage.current.add(item.id);
    const originalIndex = items.findIndex((candidate) => candidate.id === item.id);

    resetMessages();
    setItems((current) => current.filter((candidate) => candidate.id !== item.id));
    adjustInbox(-1);

    const rollback = () => {
      setItems((current) => {
        if (current.some((candidate) => candidate.id === item.id)) return current;
        const next = [...current];
        const at = Math.min(Math.max(originalIndex, 0), next.length);
        next.splice(at, 0, item);
        return next;
      });
      adjustInbox(1);
      setError(t("inbox.triage.failed"));
    };

    try {
      const result = await triage({ inboxItemId: item.id, target });
      if (!result.ok) return rollback();
      setStatus(t(TRIAGE_DONE_KEYS[target]));
      router.refresh();
    } catch {
      rollback();
    } finally {
      inFlightTriage.current.delete(item.id);
    }
  }

  function focusCapture(): void {
    document.getElementById("inbox-capture")?.focus();
  }

  const captureDisabled = submitting || captureText.trim().length === 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="label-mono uppercase text-text-secondary">
            <span className="md:hidden" data-testid="inbox-pending-mobile">
              {t("inbox.eyebrow.triage")} · {mobilePending}
            </span>
            <span className="hidden md:inline">
              {dateLabel} · {t("inbox.eyebrow.triage")}
            </span>
          </p>
          <h1 className="text-headline-md font-semibold text-text-primary">
            {t("inbox.heading")}
          </h1>
        </div>

        <span
          data-testid="inbox-pending-chip"
          className="hidden items-center gap-2 rounded-md border border-border-subtle bg-surface-raised px-3 py-1.5 md:inline-flex"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-primary-container"
          />
          <span className="label-mono uppercase text-text-primary">{chipLabel}</span>
        </span>
      </header>

      <section
        aria-labelledby="inbox-capture-heading"
        className="flex flex-col gap-4 rounded-lg border border-border-prominent bg-surface-raised p-4 md:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="inbox-capture-heading"
            className="label-mono uppercase text-primary-container"
          >
            {t("inbox.terminal.title")}
          </h2>
          <span className="hidden font-mono text-code-inline text-text-secondary md:inline">
            {t("inbox.terminal.hint")}
          </span>
        </div>

        <form
          onSubmit={handleCapture}
          className="flex flex-col gap-3 md:flex-row md:items-center"
        >
          <div className="relative min-w-0 flex-1">
            <Terminal
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-container"
            />
            <label htmlFor="inbox-capture" className="sr-only">
              {t("inbox.capture.label")}
            </label>
            <Input
              id="inbox-capture"
              type="text"
              value={captureText}
              onChange={(event) => setCaptureText(event.target.value)}
              placeholder={t("inbox.capture.placeholder")}
              autoComplete="off"
              className="w-full py-2 pl-10 pr-3 text-body-sm"
            />
          </div>
          <button
            type="submit"
            disabled={captureDisabled}
            aria-label={t("inbox.capture.submit")}
            className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-lg bg-primary-container px-4 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 md:w-auto"
          >
            {submitting ? (
              t("inbox.capture.saving")
            ) : (
              <>
                <span className="hidden md:inline">{t("inbox.capture.desktop")}</span>
                <span className="md:hidden">{t("inbox.capture.mobile")}</span>
              </>
            )}
          </button>
        </form>
      </section>

      <section aria-labelledby="inbox-queue-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <h2
            id="inbox-queue-heading"
            className="text-headline-sm font-semibold text-text-primary md:text-headline-md"
          >
            {t("inbox.queue.heading")} ({count})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
              <label htmlFor="inbox-filter" className="sr-only">
                {t("inbox.filter.label")}
              </label>
              <Input
                id="inbox-filter"
                type="search"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder={t("inbox.filter.placeholder")}
                autoComplete="off"
                className="min-h-11 w-full min-w-0 py-2 text-body-sm sm:w-56"
              />
              {filter.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter("")}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-md border border-border-subtle bg-transparent px-3 label-mono uppercase text-text-secondary transition-colors hover:border-border-prominent hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {t("inbox.filter.clearShort")}
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setStatus(t("inbox.aiNotice"));
              }}
              className="inline-flex min-h-11 shrink-0 items-center rounded-md border border-border-subtle bg-transparent px-3 label-mono uppercase text-text-secondary transition-colors hover:border-border-prominent hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {t("inbox.queue.askAi")}
            </button>
          </div>
        </div>

        {status ? (
          <p
            role="status"
            className={cn(
              "rounded-lg border border-primary-container/40 bg-surface-overlay px-4 py-3 text-body-sm text-text-primary",
            )}
          >
            {status}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-error-container/40 bg-surface-overlay px-4 py-3 text-body-sm text-error"
          >
            {error}
          </p>
        ) : null}

        {count === 0 ? (
          <EmptyState
            title={t("inbox.empty")}
            description={t("inbox.emptyDescription")}
            action={
              <button
                type="button"
                onClick={focusCapture}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary-container px-4 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {t("inbox.emptyAction")}
              </button>
            }
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            title={t("inbox.filter.emptyTitle")}
            description={t("inbox.filter.emptyDescription")}
            action={
              <button
                type="button"
                onClick={() => setFilter("")}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-border-subtle bg-transparent px-4 text-body-sm text-text-primary transition-colors hover:border-border-prominent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {t("inbox.filter.clear")}
              </button>
            }
          />
        ) : (
          <ul
            data-testid="inbox-queue"
            className="flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-lg md:border md:border-border-subtle md:divide-y md:divide-border-subtle md:bg-surface-raised"
          >
            {visibleItems.map((item) => (
              <InboxItemCard key={item.id} item={item} onTriage={handleTriage} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
