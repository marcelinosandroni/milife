"use client";

import { useSyncExternalStore } from "react";

/** Matches the app's `md` breakpoint: desktop layout from 768px up. */
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

/**
 * Server and hydration render the desktop layout, so the first client paint
 * matches the server HTML; narrow viewports swap to the mobile layout right
 * after hydration without a mismatch warning.
 */
function getServerSnapshot(): boolean {
  return true;
}

export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
