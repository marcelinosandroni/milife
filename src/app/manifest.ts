import type { MetadataRoute } from "next";

import { DESIGN_TOKENS } from "@/shared/lib/design-tokens";

/**
 * The web app manifest.
 *
 * Colours come from `DESIGN_TOKENS`, the single TS mirror of
 * `src/app/theme.css`: a manifest is JSON fetched by the operating system,
 * which evaluates no CSS, so `var(--color-surface-base)` would arrive as the
 * literal string. `theme_color` and `background_color` are what the OS paints
 * around the app before any CSS loads, so the mirror is parity-tested.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "milife",
    short_name: "milife",
    description: "Personal life OS with an AI assistant.",
    start_url: "/",
    display: "standalone",
    background_color: DESIGN_TOKENS.surfaceBase,
    theme_color: DESIGN_TOKENS.surfaceBase,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
