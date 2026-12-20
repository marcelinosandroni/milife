"use client";

import { cn } from "@/shared/lib/cn";
import {
  Tabs as BehaviorTabs,
  TabsList as BehaviorTabsList,
  TabsPanel as BehaviorTabsPanel,
  TabsTab as BehaviorTabsTab,
} from "./behaviors/tabs";

type Styled<T extends (...args: never[]) => unknown> = Omit<
  Parameters<T>[0],
  "className"
> & {
  className?: string;
};

export const Tabs = BehaviorTabs;

export function TabsList({ className, ...props }: Styled<typeof BehaviorTabsList>) {
  return (
    <BehaviorTabsList
      className={cn(
        "flex flex-wrap items-center gap-1 border-b border-border-subtle",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTab({ className, ...props }: Styled<typeof BehaviorTabsTab>) {
  return (
    <BehaviorTabsTab
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-t-md px-4 font-mono text-label-mono font-semibold uppercase tracking-[0.06em] text-text-secondary transition-colors",
        "hover:text-text-primary",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        "data-selected:border-b-2 data-selected:border-primary data-selected:text-primary",
        "data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function TabsPanel({ className, ...props }: Styled<typeof BehaviorTabsPanel>) {
  return (
    <BehaviorTabsPanel
      className={cn(
        "pt-4 text-body-md text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}
