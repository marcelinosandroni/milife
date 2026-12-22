"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/shared/lib/cn";
import { Listbox, ListboxItem } from "./behaviors/listbox";

const chipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 font-mono text-label-mono font-semibold uppercase leading-4 tracking-[0.06em]",
  {
    variants: {
      tone: {
        quiet: "border-border-subtle bg-surface-raised text-text-secondary",
        accent: "border-primary/40 bg-primary/10 text-primary",
        outline: "border-border-prominent text-text-primary",
      },
    },
    defaultVariants: { tone: "quiet" },
  },
);

export interface ChipProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof chipVariants> {}

export function Chip({ className, tone, ...props }: ChipProps) {
  return (
    <span data-slot="chip" className={cn(chipVariants({ tone }), className)} {...props} />
  );
}

export interface ChipItem {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface ChipGroupProps {
  items: readonly ChipItem[];
  value?: string[];
  defaultValue?: string[];
  onValueChange?: (value: string[]) => void;
  "aria-label": string;
  className?: string;
}

export interface ChipSelectProps {
  items: readonly ChipItem[];
  value: string;
  onValueChange?: (value: string) => void;
  "aria-label": string;
  className?: string;
}

/**
 * Single-select filter chips: selection, roving focus, arrow keys and typeahead
 * come from the UI SDK Listbox. Square-cornered accent skin, as in the Stitch
 * "Tarefas" filters.
 */
export function ChipSelect({
  items,
  value,
  onValueChange,
  "aria-label": ariaLabel,
  className,
}: ChipSelectProps) {
  return (
    <Listbox
      orientation="horizontal"
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") onValueChange?.(next);
      }}
      aria-label={ariaLabel}
      className={cn("flex flex-wrap gap-2", className)}
    >
      {items.map((item) => (
        <ListboxItem
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          className={cn(
            "inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-sm border border-border-subtle bg-surface-raised px-3 font-mono text-label-mono font-semibold uppercase tracking-[0.06em] text-text-secondary transition-colors",
            "hover:border-border-prominent hover:text-text-primary",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
            "data-highlighted:border-border-prominent",
            "data-selected:border-primary data-selected:bg-primary/10 data-selected:text-primary",
            "data-disabled:opacity-50",
          )}
        >
          {item.label}
        </ListboxItem>
      ))}
    </Listbox>
  );
}

/**
 * Multi-select filter chips. Keyboard, selection, roving focus and typeahead
 * come from the UI SDK Listbox; the chip skin stays on the theme tokens.
 */
export function ChipGroup({
  items,
  value,
  defaultValue,
  onValueChange,
  "aria-label": ariaLabel,
  className,
}: ChipGroupProps) {
  return (
    <Listbox
      multiple
      orientation="horizontal"
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(next)}
      aria-label={ariaLabel}
      className={cn("flex flex-wrap gap-2", className)}
    >
      {items.map((item) => (
        <ListboxItem
          key={item.value}
          value={item.value}
          disabled={item.disabled}
          className={cn(
            "inline-flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full border border-border-subtle bg-surface-raised px-4 font-mono text-label-mono font-semibold uppercase tracking-[0.06em] text-text-secondary transition-colors",
            "hover:border-border-prominent hover:text-text-primary",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
            "data-highlighted:border-border-prominent",
            "data-selected:border-primary data-selected:bg-primary data-selected:text-on-primary",
            "data-disabled:opacity-50",
          )}
        >
          {item.label}
        </ListboxItem>
      ))}
    </Listbox>
  );
}
