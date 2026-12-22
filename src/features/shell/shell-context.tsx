"use client";

import { createContext, useContext } from "react";

/**
 * Shell-wide state that feature pages can adjust while they own the real
 * Server Action call. Today the only shared lever is the optimistic inbox
 * counter: capture adds one, triage removes one, failures roll it back.
 */
export interface ShellState {
  adjustInbox: (delta: number) => void;
}

const ShellStateContext = createContext<ShellState>({
  adjustInbox: () => {},
});

export const ShellStateProvider = ShellStateContext.Provider;

export function useShellState(): ShellState {
  return useContext(ShellStateContext);
}
