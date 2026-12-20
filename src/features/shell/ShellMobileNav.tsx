"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/shared/lib/cn";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/shared/ui/popup";
import { ThemeSwitcher } from "@/shared/ui/theme-switcher";
import { ShellNavIcon } from "./nav-icons";
import {
  formatCounter,
  SHELL_BOTTOM_NAV,
  SHELL_MORE_NAV,
  type ShellCounters,
  type ShellNavId,
} from "./shell-nav";

export interface ShellMobileNavProps {
  activeId: ShellNavId | null;
  counters: ShellCounters;
}

/**
 * Mobile navigation below 768px: the four primary stops and a "Mais" popover
 * holding the rest (Ideias, Áreas, Habilidades, Planos, Revisão, Insights) plus
 * the theme control, since the header only keeps language + Capturar there.
 */
export function ShellMobileNav({ activeId, counters }: ShellMobileNavProps) {
  const t = useT();
  const [moreOpen, setMoreOpen] = useState(false);
  const tabClass =
    "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

  return (
    <nav
      aria-label={t("shell.bottomNav")}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border-subtle bg-surface-base/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {SHELL_BOTTOM_NAV.map((item) => {
        const active = activeId === item.id;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              tabClass,
              active ? "text-primary" : "text-text-secondary hover:text-text-primary",
            )}
          >
            <ShellNavIcon id={item.id} />
            <span className="label-mono">{t(item.labelKey)}</span>
          </Link>
        );
      })}

      <Popover open={moreOpen} onOpenChange={setMoreOpen}>
        <PopoverTrigger
          aria-label={t("nav.more")}
          className="w-full flex-col gap-0.5 rounded-md border-0 bg-transparent px-1 py-2 text-body-sm font-normal text-text-secondary hover:border-transparent hover:text-text-primary aria-expanded:text-primary"
        >
          <LayoutGrid aria-hidden="true" className="h-[18px] w-[18px]" />
          <span className="label-mono">{t("nav.more")}</span>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" className="w-64 p-4">
          <PopoverTitle>{t("nav.more")}</PopoverTitle>
          <div className="flex flex-col gap-0.5">
            {SHELL_MORE_NAV.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-md px-2 text-body-sm text-text-secondary transition-colors hover:bg-surface-container-low hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ShellNavIcon id={item.id} />
                <span className="flex-1">{t(item.labelKey)}</span>
                {item.counter ? (
                  <span className="label-mono">
                    {formatCounter(counters[item.counter])}
                  </span>
                ) : null}
              </Link>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
            <span className="label-mono">{t("shell.theme")}</span>
            <ThemeSwitcher />
          </div>
        </PopoverContent>
      </Popover>
    </nav>
  );
}
