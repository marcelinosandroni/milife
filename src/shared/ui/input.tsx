import type { ComponentPropsWithRef } from "react";

import { cn } from "@/shared/lib/cn";

/**
 * Text input. Uses `ComponentPropsWithRef` so React 19 callers can pass `ref`
 * directly (for focus management and input history) without a wrapper.
 */
export function Input({ className, ...props }: ComponentPropsWithRef<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "field min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}
