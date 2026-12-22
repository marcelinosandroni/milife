"use client";

import { registerShortcut } from "@ui-sdk/core/shortcuts";
import { type FormEvent, type RefObject, useEffect, useId, useState } from "react";
import { capture } from "@/features/capture/actions";
import { CAPTURE_OPEN_EVENT } from "@/features/capture/open-capture";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/popup";

const CAPTURE_INPUT_SELECTOR = "[data-capture-input]";

export interface CaptureOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Snapshot before the counter moves, so a failed action can roll back. */
  onCaptureStart: () => void;
  onCaptureFailed: () => void;
  onCaptured: (data: { inboxItemId: string; xp: number }) => void;
  /** Element focused before the overlay opened; Esc returns focus to it. */
  returnFocusRef: RefObject<HTMLElement | null>;
}

/**
 * Global one-field capture. Quick capture has a single text field: `Enter`
 * saves through the `capture` Server Action and `Esc` closes the dialog,
 * returning focus to wherever the owner was. `mod+k` and `N` open it from any
 * route; both are page shortcuts, so a layered modal pauses them.
 */
export function CaptureOverlay({
  open,
  onOpenChange,
  onCaptureStart,
  onCaptureFailed,
  onCaptured,
  returnFocusRef,
}: CaptureOverlayProps) {
  const t = useT();
  const inputId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const openCapture = () => onOpenChange(true);
    const offModK = registerShortcut("mod+k", openCapture, {
      description: t("capture.title"),
    });
    const offN = registerShortcut("n", openCapture, {
      description: t("capture.title"),
    });
    window.addEventListener(CAPTURE_OPEN_EVENT, openCapture);
    return () => {
      offModK();
      offN();
      window.removeEventListener(CAPTURE_OPEN_EVENT, openCapture);
    };
  }, [onOpenChange, t]);

  useEffect(() => {
    if (!open) setError(null);
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = value.trim();
    if (text.length === 0 || submitting) return;

    setSubmitting(true);
    setError(null);
    onCaptureStart();

    const result = await capture({ text }).catch(() => null);
    setSubmitting(false);

    if (!result?.ok) {
      onCaptureFailed();
      setError(
        result?.error.code === "invalid_input" ? t("capture.empty") : t("capture.failed"),
      );
      return;
    }

    setValue("");
    onCaptured(result.data);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent
        initialFocus={CAPTURE_INPUT_SELECTOR}
        finalFocus={() => returnFocusRef.current ?? undefined}
        className="border-primary-container/40"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>{t("capture.title")}</DialogTitle>
            <DialogDescription>{t("capture.empty")}</DialogDescription>
          </div>
          <DialogClose aria-label={t("common.close")} className="shrink-0 px-2">
            <span aria-hidden="true" className="text-headline-sm leading-none">
              &times;
            </span>
          </DialogClose>
        </div>

        <form className="mt-4 flex flex-col gap-3" onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className="sr-only">
            {t("capture.inputLabel")}
          </label>
          <Input
            id={inputId}
            data-capture-input=""
            name="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={t("capture.placeholder")}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
            className="w-full rounded-md border border-border-prominent bg-surface-base px-3 font-body text-body-md text-text-primary placeholder:text-text-muted"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="label-mono text-text-secondary">{t("capture.hint")}</p>
            <Button
              type="submit"
              size="sm"
              className="min-h-11 px-4"
              disabled={submitting || value.trim().length === 0}
            >
              {t("capture.submit")}
            </Button>
          </div>
          {error ? (
            <p id={`${inputId}-error`} role="alert" className="text-body-sm text-error">
              {error}
            </p>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
