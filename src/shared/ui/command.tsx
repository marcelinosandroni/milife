"use client";

import { cn } from "@/shared/lib/cn";
import {
  Command as BehaviorCommand,
  CommandEmpty as BehaviorEmpty,
  CommandGroup as BehaviorGroup,
  CommandGroupLabel as BehaviorGroupLabel,
  CommandInput as BehaviorInput,
  CommandItem as BehaviorItem,
  CommandList as BehaviorList,
  CommandSeparator as BehaviorSeparator,
} from "./behaviors/command";

type Styled<T extends (...args: never[]) => unknown> = Omit<
  Parameters<T>[0],
  "className"
> & {
  className?: string;
};

export function Command({ className, ...props }: Styled<typeof BehaviorCommand>) {
  return <BehaviorCommand className={cn("flex flex-col gap-2", className)} {...props} />;
}

export function CommandInput({ className, ...props }: Styled<typeof BehaviorInput>) {
  return (
    <BehaviorInput
      className={cn(
        "field min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}

export function CommandList({ className, ...props }: Styled<typeof BehaviorList>) {
  return (
    <BehaviorList
      className={cn(
        "max-h-80 overflow-y-auto rounded-md border border-border-subtle bg-surface-base p-1",
        className,
      )}
      {...props}
    />
  );
}

export function CommandEmpty({ className, ...props }: Styled<typeof BehaviorEmpty>) {
  return (
    <BehaviorEmpty
      className={cn("px-3 py-6 text-center text-body-sm text-text-muted", className)}
      {...props}
    />
  );
}

export function CommandGroup({ className, ...props }: Styled<typeof BehaviorGroup>) {
  return <BehaviorGroup className={cn("flex flex-col gap-0.5", className)} {...props} />;
}

export function CommandGroupLabel({
  className,
  ...props
}: Styled<typeof BehaviorGroupLabel>) {
  return (
    <BehaviorGroupLabel className={cn("label-mono px-3 py-1", className)} {...props} />
  );
}

export function CommandItem({ className, ...props }: Styled<typeof BehaviorItem>) {
  return (
    <BehaviorItem
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-body-sm text-text-primary transition-colors",
        "data-highlighted:bg-surface-container-high data-highlighted:text-primary",
        "data-disabled:pointer-events-none data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function CommandSeparator({
  className,
  ...props
}: Styled<typeof BehaviorSeparator>) {
  return (
    <BehaviorSeparator
      className={cn("my-1 h-px bg-border-subtle", className)}
      {...props}
    />
  );
}
