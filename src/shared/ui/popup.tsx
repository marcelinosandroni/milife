"use client";

import { cn } from "@/shared/lib/cn";
import {
  DialogBackdrop as BehaviorBackdrop,
  Dialog as BehaviorDialog,
  DialogClose as BehaviorDialogClose,
  DialogContent as BehaviorDialogContent,
  DialogDescription as BehaviorDialogDescription,
  DialogTitle as BehaviorDialogTitle,
  DialogTrigger as BehaviorDialogTrigger,
  Popover as BehaviorPopover,
  PopoverClose as BehaviorPopoverClose,
  PopoverContent as BehaviorPopoverContent,
  PopoverDescription as BehaviorPopoverDescription,
  PopoverTitle as BehaviorPopoverTitle,
  PopoverTrigger as BehaviorPopoverTrigger,
} from "./behaviors/popup";

type Styled<T extends (...args: never[]) => unknown> = Omit<
  Parameters<T>[0],
  "className"
> & {
  className?: string;
};

const triggerClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-subtle bg-surface-raised px-4 text-body-sm font-medium text-text-primary transition-colors hover:border-border-prominent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-disabled:opacity-50";

const closeClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-body-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const panelClass =
  "z-50 rounded-lg border border-border-subtle bg-surface-overlay p-4 text-text-primary shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export const Dialog = BehaviorDialog;

export function DialogTrigger({
  className,
  ...props
}: Styled<typeof BehaviorDialogTrigger>) {
  return <BehaviorDialogTrigger className={cn(triggerClass, className)} {...props} />;
}

export function DialogBackdrop({ className, ...props }: Styled<typeof BehaviorBackdrop>) {
  return (
    <BehaviorBackdrop
      className={cn("fixed inset-0 z-40 bg-surface-base/80 backdrop-blur-sm", className)}
      {...props}
    />
  );
}

export function DialogContent({
  className,
  ...props
}: Styled<typeof BehaviorDialogContent>) {
  return (
    <BehaviorDialogContent
      className={cn(
        "z-50 m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-border-subtle bg-surface-overlay p-6 text-text-primary shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: Styled<typeof BehaviorDialogTitle>) {
  return (
    <BehaviorDialogTitle
      className={cn("text-headline-sm text-text-primary", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: Styled<typeof BehaviorDialogDescription>) {
  return (
    <BehaviorDialogDescription
      className={cn("mt-2 text-body-sm text-text-secondary", className)}
      {...props}
    />
  );
}

export function DialogClose({ className, ...props }: Styled<typeof BehaviorDialogClose>) {
  return <BehaviorDialogClose className={cn(closeClass, className)} {...props} />;
}

export const Popover = BehaviorPopover;

export function PopoverTrigger({
  className,
  ...props
}: Styled<typeof BehaviorPopoverTrigger>) {
  return <BehaviorPopoverTrigger className={cn(triggerClass, className)} {...props} />;
}

export function PopoverContent({
  className,
  ...props
}: Styled<typeof BehaviorPopoverContent>) {
  return (
    <BehaviorPopoverContent
      className={cn("min-w-56", panelClass, className)}
      {...props}
    />
  );
}

export function PopoverTitle({
  className,
  ...props
}: Styled<typeof BehaviorPopoverTitle>) {
  return (
    <BehaviorPopoverTitle
      className={cn("mb-2 text-body-md font-semibold text-text-primary", className)}
      {...props}
    />
  );
}

export function PopoverDescription({
  className,
  ...props
}: Styled<typeof BehaviorPopoverDescription>) {
  return (
    <BehaviorPopoverDescription
      className={cn("mb-2 text-body-sm text-text-secondary", className)}
      {...props}
    />
  );
}

export function PopoverClose({
  className,
  ...props
}: Styled<typeof BehaviorPopoverClose>) {
  return <BehaviorPopoverClose className={cn(closeClass, className)} {...props} />;
}
