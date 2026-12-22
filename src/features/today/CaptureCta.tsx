"use client";

import { Zap } from "lucide-react";

import { requestCapture } from "@/features/capture/open-capture";
import { useT } from "@/lib/i18n/client";

/**
 * Quick capture CTA of the Hoje header. Opens the shell-owned overlay through
 * the `milife:capture-open` window event — the one capture field stays in the
 * shell. Hidden on mobile, where the shell header already carries `Capturar`.
 */
export function CaptureCta() {
  const t = useT();

  return (
    <button
      type="button"
      data-testid="today-capture-cta"
      aria-keyshortcuts="N"
      onClick={requestCapture}
      className="btn-primary hidden min-h-11 px-4 text-body-sm md:inline-flex"
    >
      <Zap aria-hidden="true" className="h-4 w-4" />
      {t("today.quickCapture")}
      <kbd className="rounded-sm border border-on-primary/30 px-1.5 font-mono text-label-mono text-on-primary">
        N
      </kbd>
    </button>
  );
}
