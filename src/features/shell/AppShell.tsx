"use client";

import { ariaKeyshortcuts, formatShortcut } from "@ui-sdk/core";
import { Bolt } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptureOverlay } from "@/features/capture/CaptureOverlay";
import { LocaleSwitcher, useT } from "@/lib/i18n/client";
import { ThemeSwitcher } from "@/shared/ui/theme-switcher";
import { ShellMobileNav } from "./ShellMobileNav";
import { ShellSidebar } from "./ShellSidebar";
import { ShellStateProvider } from "./shell-context";
import { type ShellCounters, type ShellNavId, shellSection } from "./shell-nav";

export interface AppShellProps {
  children: ReactNode;
  counters: ShellCounters;
  userLabel: string;
  todayLabel: string;
}

/**
 * App shell shared by every signed-in route: desktop sidebar (Stitch 01),
 * mobile bottom tabs (Stitch 02), a sticky header with the language selector,
 * the `Capturar` overlay (mod+k / N), and the content column with the 12-column
 * grid capped at 1320px. The overlay owns the one capture field; the shell
 * keeps the counters in state, updates the inbox one optimistically, rolls it
 * back if the Server Action fails, then refreshes from the server on success.
 */
export function AppShell({
  children,
  counters: initialCounters,
  userLabel,
  todayLabel,
}: AppShellProps) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const section = shellSection(pathname);

  const [counters, setCounters] = useState(initialCounters);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCounters(initialCounters);
  }, [initialCounters]);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const adjustInbox = useCallback((delta: number) => {
    setCounters((current) => ({
      ...current,
      inbox: Math.max(0, current.inbox + delta),
    }));
  }, []);

  const shellState = useMemo(() => ({ adjustInbox }), [adjustInbox]);

  const handleOpenChange = useCallback((next: boolean) => {
    if (next) {
      const active = document.activeElement;
      returnFocusRef.current =
        active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setCaptureOpen(next);
  }, []);

  const openCapture = useCallback(() => handleOpenChange(true), [handleOpenChange]);

  const handleCaptureStart = useCallback(() => {
    setCounters((current) => ({ ...current, inbox: current.inbox + 1 }));
  }, []);

  const handleCaptureFailed = useCallback(() => {
    setCounters((current) => ({ ...current, inbox: Math.max(0, current.inbox - 1) }));
  }, []);

  const handleCaptured = useCallback(() => {
    setNotice(t("capture.saved"));
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 4000);
    router.refresh();
  }, [router, t]);

  return (
    <ShellStateProvider value={shellState}>
      <div
        data-app-shell=""
        className="flex min-h-screen bg-surface-base text-text-primary"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface-overlay focus:px-4 focus:py-3 focus:text-body-sm focus:text-text-primary"
        >
          {t("shell.skipToContent")}
        </a>

        <ShellSidebar
          counters={counters}
          userLabel={userLabel}
          onOpenCapture={openCapture}
        />

        <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-0">
          <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-base/85 px-4 py-3 backdrop-blur-xl md:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex items-center gap-2 md:hidden">
                <span
                  aria-hidden="true"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary-container text-on-primary"
                >
                  <Bolt className="h-3.5 w-3.5" />
                </span>
                <span className="text-body-md font-bold text-text-primary">
                  {t("app.name")}
                </span>
                {section ? (
                  <span className="label-mono truncate">· {t(section.labelKey)}</span>
                ) : null}
              </span>
              <div className="hidden min-w-0 flex-col md:flex">
                <span className="label-mono truncate">{todayLabel}</span>
                <p className="truncate text-headline-sm font-semibold text-text-primary">
                  {section ? t(section.labelKey) : t("app.name")}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 md:gap-2">
              <LocaleSwitcher />
              <span className="hidden md:inline-flex">
                <ThemeSwitcher />
              </span>
              <button
                type="button"
                onClick={openCapture}
                aria-keyshortcuts={ariaKeyshortcuts("n")}
                className="hidden min-h-11 items-center gap-2 rounded-lg bg-primary-container px-4 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:inline-flex"
              >
                <Bolt aria-hidden="true" className="h-4 w-4" />
                <span>{t("capture.title")}</span>
                <kbd className="label-mono rounded bg-surface-base/20 px-1.5 py-0.5 text-on-primary">
                  [{formatShortcut("n")}]
                </kbd>
              </button>
              <button
                type="button"
                onClick={openCapture}
                aria-keyshortcuts={ariaKeyshortcuts("n")}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-container px-3 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:hidden"
              >
                <Bolt aria-hidden="true" className="h-4 w-4" />
                <span>{t("shell.capture")}</span>
              </button>
            </div>
          </header>

          <main id="main-content" className="container-grid grid-12 flex-1 py-6 md:py-8">
            <div className="col-span-full">{children}</div>
          </main>
        </div>

        <ShellMobileNav
          activeId={(section?.id as ShellNavId | undefined) ?? null}
          counters={counters}
        />

        <CaptureOverlay
          open={captureOpen}
          onOpenChange={handleOpenChange}
          onCaptureStart={handleCaptureStart}
          onCaptureFailed={handleCaptureFailed}
          onCaptured={handleCaptured}
          returnFocusRef={returnFocusRef}
        />

        {notice ? (
          <p
            role="status"
            className="fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-lg border border-primary-container/40 bg-surface-overlay px-4 py-3 text-body-sm text-text-primary shadow-xl"
          >
            {notice}
          </p>
        ) : null}
      </div>
    </ShellStateProvider>
  );
}
