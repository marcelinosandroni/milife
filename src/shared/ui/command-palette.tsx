"use client";

import { useState } from "react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./popup";

export interface CommandPaletteAction {
  value: string;
  label: string;
  keywords?: string[];
  disabled?: boolean;
}

export interface CommandPaletteProps {
  triggerLabel: string;
  title: string;
  description?: string;
  placeholder?: string;
  emptyLabel?: string;
  actions: readonly CommandPaletteAction[];
  onAction: (value: string) => void;
  className?: string;
}

/**
 * Command palette base: popup (Dialog) + ranked listbox + typeahead, all from
 * the UI SDK. Filtering, arrow navigation and highlight are handled by Command;
 * this shell closes the popup and reports the chosen value.
 */
export function CommandPalette({
  triggerLabel,
  title,
  description,
  placeholder = "Type a command…",
  emptyLabel = "No matching commands",
  actions,
  onAction,
  className,
}: CommandPaletteProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger>{triggerLabel}</DialogTrigger>
      <DialogBackdrop />
      <DialogContent className={className} initialFocus="[data-slot='command-input']">
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
        <Command
          onAction={(value) => {
            onAction(value);
            setOpen(false);
          }}
        >
          <CommandInput aria-label={placeholder} placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            <CommandGroup>
              {actions.map((action) => (
                <CommandItem
                  key={action.value}
                  value={action.value}
                  label={action.label}
                  keywords={action.keywords}
                  disabled={action.disabled}
                >
                  {action.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
