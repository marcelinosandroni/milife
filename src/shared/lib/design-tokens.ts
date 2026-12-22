/**
 * Hex mirrors of the design tokens for the two contexts that cannot read
 * CSS variables: the web manifest (evaluated by the OS, no CSS) and the
 * Satori OG image (rendered on the server, no CSS).
 *
 * The source of truth is `src/app/theme.css`; these values mirror it and
 * `tests/unit/theme-tokens.test.ts` asserts parity against
 * `docs/design/design_tokens.json`. Change a token in `theme.css` first.
 */
export const DESIGN_TOKENS = {
  surfaceBase: "#0a0d12",
  primary: "#baf336",
  textPrimary: "#f4f1ea",
  textSecondary: "#94a3b8",
  borderSubtle: "#1e2633",
} as const;
