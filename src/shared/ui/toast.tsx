"use client";

import { cn } from "@/shared/lib/cn";
import {
  ToastAction as BehaviorAction,
  ToastClose as BehaviorClose,
  ToastDescription as BehaviorDescription,
  ToastRegion as BehaviorRegion,
  ToastTitle as BehaviorTitle,
  Toast as BehaviorToast,
} from "./behaviors/toast";

export { createToaster, toast } from "./behaviors/toast";

type Styled<T extends (...args: never[]) => unknown> = Omit<
  Parameters<T>[0],
  "className"
> & {
  className?: string;
};

export const ToastRegion = BehaviorRegion;

export function Toast({ className, ...props }: Styled<typeof BehaviorToast>) {
  return (
    <BehaviorToast
      className={cn(
        "flex items-start gap-3 rounded-lg border border-border-subtle bg-surface-overlay p-4 text-body-sm text-text-primary shadow-xl",
        "data-type=success:border-primary/50",
        "data-type=error:border-error/60",
        className,
      )}
      {...props}
    />
  );
}

export function ToastTitle({ className, ...props }: Styled<typeof BehaviorTitle>) {
  return (
    <BehaviorTitle
      className={cn("text-body-md font-semibold text-text-primary", className)}
      {...props}
    />
  );
}

export function ToastDescription({
  className,
  ...props
}: Styled<typeof BehaviorDescription>) {
  return (
    <BehaviorDescription
      className={cn("mt-1 text-body-sm text-text-secondary", className)}
      {...props}
    />
  );
}

export function ToastAction({ className, ...props }: Styled<typeof BehaviorAction>) {
  return (
    <BehaviorAction
      className={cn(
        "inline-flex min-h-11 items-center rounded-md px-3 text-body-sm font-medium text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}

export function ToastClose({ className, ...props }: Styled<typeof BehaviorClose>) {
  return (
    <BehaviorClose
      className={cn(
        "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}
