"use client";

import { cn } from "@/shared/lib/cn";
import {
  ProgressIndicator as BehaviorIndicator,
  ProgressLabel as BehaviorLabel,
  Progress as BehaviorProgress,
  ProgressTrack as BehaviorTrack,
  ProgressValue as BehaviorValue,
} from "./behaviors/progress";

type Styled<T extends (...args: never[]) => unknown> = Omit<
  Parameters<T>[0],
  "className"
> & {
  className?: string;
};

export function Progress({ className, ...props }: Styled<typeof BehaviorProgress>) {
  return <BehaviorProgress className={cn("flex flex-col gap-2", className)} {...props} />;
}

export function ProgressLabel({ className, ...props }: Styled<typeof BehaviorLabel>) {
  return (
    <BehaviorLabel
      className={cn(
        "font-mono text-label-mono uppercase tracking-[0.06em] text-text-secondary",
        className,
      )}
      {...props}
    />
  );
}

export function ProgressValue({ className, ...props }: Styled<typeof BehaviorValue>) {
  return (
    <BehaviorValue
      className={cn("font-mono text-label-mono text-text-primary", className)}
      {...props}
    />
  );
}

export function ProgressTrack({ className, ...props }: Styled<typeof BehaviorTrack>) {
  return (
    <BehaviorTrack
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-surface-container-high",
        className,
      )}
      {...props}
    />
  );
}

export function ProgressIndicator({
  className,
  ...props
}: Styled<typeof BehaviorIndicator>) {
  return (
    <BehaviorIndicator
      className={cn(
        "h-full rounded-full bg-primary transition-[width] duration-200",
        className,
      )}
      {...props}
    />
  );
}
