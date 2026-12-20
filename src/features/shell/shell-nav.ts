import type { TranslationKey } from "@/lib/i18n/dictionary";

/** Counters the shell sidebar shows next to the main destinations. */
export interface ShellCounters {
  today: number;
  inbox: number;
  tasks: number;
  ideas: number;
}

export type ShellCounterKey = keyof ShellCounters;

export type ShellNavId =
  | "today"
  | "inbox"
  | "tasks"
  | "ideas"
  | "areas"
  | "skills"
  | "plans"
  | "review"
  | "assistant"
  | "insights";

export interface ShellNavItem {
  id: ShellNavId;
  href: string;
  labelKey: TranslationKey;
  counter?: ShellCounterKey;
  /** Assistant has a live status dot in the Stitch sidebar. */
  liveDot?: boolean;
}

/**
 * Desktop sidebar order, copied from the Stitch screens (01/02). The hrefs
 * match the app routes defined in the plan, not the current placeholder `/app`.
 */
export const SHELL_NAV: readonly ShellNavItem[] = [
  { id: "today", href: "/", labelKey: "nav.today", counter: "today" },
  { id: "inbox", href: "/inbox", labelKey: "nav.inbox", counter: "inbox" },
  { id: "tasks", href: "/tarefas", labelKey: "nav.tasks", counter: "tasks" },
  { id: "ideas", href: "/ideias", labelKey: "ideas.title", counter: "ideas" },
  { id: "areas", href: "/areas", labelKey: "nav.areas" },
  { id: "skills", href: "/habilidades", labelKey: "nav.skills" },
  { id: "plans", href: "/planos", labelKey: "nav.plans" },
  { id: "review", href: "/revisao", labelKey: "nav.review" },
  { id: "assistant", href: "/ia", labelKey: "nav.assistant", liveDot: true },
  { id: "insights", href: "/insights", labelKey: "nav.insights" },
];

/** Mobile bottom tabs: the four core stops plus the "Mais" sheet trigger. */
export const SHELL_BOTTOM_NAV: readonly ShellNavItem[] = SHELL_NAV.filter((item) =>
  ["today", "inbox", "tasks", "assistant"].includes(item.id),
);

/** Everything the mobile "Mais" sheet holds beyond the bottom tabs. */
export const SHELL_MORE_NAV: readonly ShellNavItem[] = SHELL_NAV.filter(
  (item) => !SHELL_BOTTOM_NAV.some((tab) => tab.id === item.id),
);

/** Two-digit counter like Stitch `03` / `07`; counts above 99 stay readable. */
export function formatCounter(value: number): string {
  return String(Math.max(0, value)).padStart(2, "0");
}

/** Matches a route to its nav item without treating `/` as a prefix of all. */
export function shellSection(pathname: string): ShellNavItem | null {
  return (
    SHELL_NAV.find((item) =>
      item.href === "/"
        ? pathname === "/"
        : pathname === item.href || pathname.startsWith(`${item.href}/`),
    ) ?? null
  );
}
