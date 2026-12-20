"use client";

import { ariaKeyshortcuts, formatShortcut } from "@ui-sdk/core";
import { Bolt, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import { ShellNavIcon } from "./nav-icons";
import { formatCounter, SHELL_NAV, type ShellCounters, shellSection } from "./shell-nav";

export interface ShellSidebarProps {
  counters: ShellCounters;
  userEmail: string;
  onOpenCapture: () => void;
}

/**
 * Desktop sidebar from Stitch screens 01/02: fixed-width left column, brand +
 * version, the lime Capturar button with its shortcut, all ten destinations
 * with live counters, and the profile footer. Hidden below 768px.
 */
export function ShellSidebar({ counters, userEmail, onOpenCapture }: ShellSidebarProps) {
  const t = useT();
  const pathname = usePathname();
  const section = shellSection(pathname);

  return (
    <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-border-subtle bg-surface-container-lowest px-4 py-6 md:sticky md:top-0 md:flex md:h-dvh">
      <div className="flex items-center gap-3 px-2">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-container text-on-primary"
        >
          <Bolt className="h-[18px] w-[18px]" />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-headline-sm font-bold leading-none text-text-primary">
            {t("app.name")}
          </span>
          <span className="label-mono mt-1">OS v2.4</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenCapture}
        aria-keyshortcuts={ariaKeyshortcuts("mod+k")}
        className="mt-7 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary-container px-3 text-body-sm font-semibold text-on-primary transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Plus aria-hidden="true" className="h-4 w-4" />
        <span>{t("shell.capture")}</span>
        <kbd className="label-mono rounded bg-surface-base/20 px-1.5 py-0.5 text-on-primary">
          {formatShortcut("mod+k")}
        </kbd>
      </button>

      <nav aria-label={t("shell.mainNav")} className="mt-6 flex flex-1 flex-col gap-1">
        {SHELL_NAV.map((item) => {
          const active = section?.id === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-body-sm text-text-secondary transition-colors hover:bg-surface-container-low hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                active &&
                  "border border-primary-container/25 bg-surface-container-low text-primary",
              )}
            >
              <ShellNavIcon id={item.id} />
              <span className="flex-1 truncate">{t(item.labelKey)}</span>
              {item.liveDot ? (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-secondary"
                />
              ) : null}
              {item.counter ? (
                <span data-counter={item.counter} className="label-mono">
                  {formatCounter(counters[item.counter])}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6 flex items-center gap-3 border-t border-border-subtle px-1 pt-4">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border-prominent bg-surface-container-low text-body-sm font-semibold text-text-primary"
        >
          {(userEmail.charAt(0) || "M").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-sm font-medium text-text-primary">
            {userEmail}
          </p>
          <p className="label-mono mt-0.5 flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
            />
            {t("nav.profileStatus")}
          </p>
        </div>
      </div>
    </aside>
  );
}
