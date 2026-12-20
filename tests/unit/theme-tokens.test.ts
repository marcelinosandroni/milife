import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { DESIGN_TOKENS } from "../../src/shared/lib/design-tokens";

/**
 * PARITY — `src/app/theme.css` is the single source of truth for the visual
 * tokens; `docs/design/design_tokens.json` is the Stitch contract the milife
 * plan reconciled against. This suite fails the moment the two drift: a
 * token edited in one place and not the other, a theme block that omits a
 * colour, a font scale that slips, or a stray hex literal in a component.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

interface StitchTypography {
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  letterSpacing?: string;
}

interface StitchTokens {
  name: string;
  colors: Record<string, string>;
  typography: Record<string, StitchTypography>;
  rounded: Record<string, string>;
  spacing: Record<string, string>;
}

const css = read("src/app/theme.css");
const stitch = JSON.parse(read("docs/design/design_tokens.json")) as StitchTokens;
const layoutSource = read("src/app/layout.tsx");

type TokenMap = Record<string, string>;

function parseDeclarations(body: string): TokenMap {
  const stripped = body.replace(/\/\*[\s\S]*?\*\//g, "");
  const declarations: TokenMap = {};
  for (const match of stripped.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    const name = match[1];
    const value = match[2];
    if (name && value) {
      declarations[name] = value.trim().replace(/\s+/g, " ");
    }
  }
  return declarations;
}

function blockBody(source: string, selector: string): string {
  const start = source.indexOf(selector);
  if (start === -1) throw new Error(`theme.css is missing the "${selector}" block`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error(`theme.css has an unclosed "${selector}" block`);
}

const norm = (value: string): string => value.replace(/\s+/g, "").toLowerCase();

const theme = parseDeclarations(blockBody(css, "@theme"));
const carbon = parseDeclarations(blockBody(css, '[data-theme="carbon"]'));
const phosphor = parseDeclarations(blockBody(css, '[data-theme="phosphor"]'));

const COLOR_TOKENS = Object.keys(theme)
  .filter((name) => name.startsWith("color-") || name.endsWith("-accent-glow"))
  .sort();

/**
 * Maps each CSS colour token to the Stitch key that defines its value.
 *
 * Three aliases are not name-identical because the kit's semantic slots and
 * Stitch's Material scheme name the same colour differently:
 * - kit `primary` is the lime signal (Stitch `primary-container`);
 * - kit `primary-dim` is Stitch `primary-fixed-dim`;
 * - kit `on-primary` (#0A0D12, plan §5.1) is Stitch `surface-base`, while
 *   Stitch `on-primary` (#253600) is the kit's `on-primary-container`.
 */
const CSS_TO_STITCH: Record<string, string> = {
  "color-surface": "surface",
  "color-surface-base": "surface-base",
  "color-surface-raised": "surface-raised",
  "color-surface-overlay": "surface-overlay",
  "color-surface-container-low": "surface-container-low",
  "color-surface-container": "surface-container",
  "color-surface-container-high": "surface-container-high",
  "color-surface-container-highest": "surface-container-highest",
  "color-surface-bright": "surface-bright",
  "color-on-surface": "on-surface",
  "color-text-primary": "text-primary",
  "color-text-secondary": "text-secondary",
  "color-text-muted": "text-muted",
  "color-border-subtle": "border-subtle",
  "color-border-prominent": "border-prominent",
  "color-outline": "outline",
  "color-outline-variant": "outline-variant",
  "color-primary": "primary-container",
  "color-primary-dim": "primary-fixed-dim",
  "color-on-primary": "surface-base",
  "color-primary-container": "primary-container",
  "color-on-primary-container": "on-primary",
  "color-secondary": "secondary",
  "color-secondary-hover": "secondary-fixed",
  "color-on-secondary": "on-secondary",
  "color-secondary-container": "secondary-container",
  "color-on-secondary-container": "on-secondary-container",
  "color-on-tertiary": "on-tertiary",
  "color-tertiary-container": "tertiary-container",
  "color-on-tertiary-container": "on-tertiary-container",
  "color-error": "error",
  "color-on-error": "on-error",
  "color-error-container": "error-container",
  "color-on-error-container": "on-error-container",
  "kpi-accent-glow": "kpi-accent-glow",
  "mint-accent-glow": "mint-accent-glow",
};

/**
 * Values the milife plan pins where Stitch's raw JSON does not carry the same
 * semantic slot: the lime hover from the button spec and the slate-blue
 * tertiary (Stitch's `tertiary` is paper white).
 */
const PLAN_PINNED: Record<string, string> = {
  "color-primary-hover": "#c8f75a",
  "color-tertiary": "#93c5fd",
};

/**
 * Stitch keys that intentionally do not map to a kit token: the Material
 * scheme's fixed/dim/paper-white slots and duplicates of the surface/text
 * tokens above. Anything new in the JSON fails until it is reconciled.
 */
const UNUSED_STITCH_KEYS = [
  "surface-dim",
  "surface-container-lowest",
  "on-surface-variant",
  "inverse-surface",
  "inverse-on-surface",
  "surface-tint",
  "primary",
  "on-primary-container",
  "inverse-primary",
  "tertiary",
  "primary-fixed",
  "on-primary-fixed",
  "on-primary-fixed-variant",
  "secondary-fixed-dim",
  "on-secondary-fixed",
  "on-secondary-fixed-variant",
  "tertiary-fixed",
  "tertiary-fixed-dim",
  "on-tertiary-fixed",
  "on-tertiary-fixed-variant",
  "background",
  "on-background",
  "surface-variant",
];

describe("theme.css × docs/design/design_tokens.json", () => {
  it("is the Stitch 'Executive Engineering Architecture' contract", () => {
    expect(stitch.name).toBe("Executive Engineering Architecture");
  });

  it("matches every Stitch colour through its semantic mapping", () => {
    for (const [cssToken, stitchKey] of Object.entries(CSS_TO_STITCH)) {
      const actual = theme[cssToken];
      const expected = stitch.colors[stitchKey];
      expect(actual, `${cssToken} is missing from @theme`).toBeDefined();
      expect(expected, `Stitch key ${stitchKey} is missing`).toBeDefined();
      expect(norm(actual ?? ""), `${cssToken} → Stitch ${stitchKey}`).toBe(
        norm(expected ?? ""),
      );
    }

    for (const [cssToken, expected] of Object.entries(PLAN_PINNED)) {
      expect(norm(theme[cssToken] ?? ""), `${cssToken} (plan-pinned)`).toBe(expected);
    }
  });

  it("accounts for every Stitch colour key — none silently dropped", () => {
    const covered = new Set([...Object.values(CSS_TO_STITCH), ...UNUSED_STITCH_KEYS]);
    expect([...covered].sort()).toEqual(Object.keys(stitch.colors).sort());
    expect(new Set(UNUSED_STITCH_KEYS).size, "unused list has duplicates").toBe(
      UNUSED_STITCH_KEYS.length,
    );
    for (const key of UNUSED_STITCH_KEYS) {
      expect(Object.values(CSS_TO_STITCH)).not.toContain(key);
    }
  });

  it("restates EVERY colour token in both [data-theme] blocks without var()", () => {
    expect(Object.keys(carbon).sort()).toEqual(COLOR_TOKENS);
    expect(Object.keys(phosphor).sort()).toEqual(COLOR_TOKENS);

    for (const token of COLOR_TOKENS) {
      expect(norm(carbon[token] ?? ""), `carbon ${token}`).toBe(norm(theme[token] ?? ""));
      expect(carbon[token], `carbon ${token} must be a literal`).not.toContain("var(");
      expect(phosphor[token], `phosphor ${token} must be a literal`).not.toContain(
        "var(",
      );
    }
  });

  it("matches the Stitch typography scale and family bindings", () => {
    const scaleTokens = Object.keys(theme)
      .filter((name) => name.startsWith("text-") && !name.includes("--"))
      .map((name) => name.slice("text-".length))
      .sort();
    expect(scaleTokens).toEqual(Object.keys(stitch.typography).sort());

    const familyTokens: Record<string, string> = {
      Manrope: "font-sans",
      "JetBrains Mono": "font-mono",
      "Playfair Display": "font-editorial",
    };
    const fontVariables: Record<string, string> = {
      Manrope: "--font-manrope",
      "JetBrains Mono": "--font-jetbrains-mono",
      "Playfair Display": "--font-playfair",
    };

    for (const [name, spec] of Object.entries(stitch.typography)) {
      const prefix = `text-${name}`;
      expect(theme[prefix], `${prefix} size`).toBe(spec.fontSize);
      expect(theme[`${prefix}--line-height`], `${prefix} line-height`).toBe(
        spec.lineHeight,
      );
      expect(theme[`${prefix}--font-weight`], `${prefix} weight`).toBe(spec.fontWeight);
      if (spec.letterSpacing) {
        expect(theme[`${prefix}--letter-spacing`], `${prefix} tracking`).toBe(
          spec.letterSpacing,
        );
      }

      const familyToken = familyTokens[spec.fontFamily];
      const fontVariable = fontVariables[spec.fontFamily];
      expect(familyToken, `no family token for ${spec.fontFamily}`).toBeDefined();
      expect(theme[familyToken ?? ""], `${familyToken} binding`).toContain(
        `var(${fontVariable})`,
      );
    }
  });

  it("matches the Stitch radii and spacing scale", () => {
    for (const [key, value] of Object.entries(stitch.rounded)) {
      expect(theme[`radius-${key}`], `radius-${key}`).toBe(value);
    }
    for (const [key, value] of Object.entries(stitch.spacing)) {
      expect(theme[`spacing-${key}`], `spacing-${key}`).toBe(value);
    }
  });

  it("pins the 12-column grid, 1320px max width and 768/1024 breakpoints", () => {
    expect(theme["grid-columns"]).toBe("12");
    expect(theme["grid-max-width"]).toBe("1320px");
    expect(theme["breakpoint-md"]).toBe("48rem"); // 768px
    expect(theme["breakpoint-lg"]).toBe("64rem"); // 1024px
  });

  it("keeps DESIGN_TOKENS (manifest / OG mirror) in sync with Stitch", () => {
    const mirror: Record<keyof typeof DESIGN_TOKENS, string> = {
      surfaceBase: "surface-base",
      primary: "primary-container",
      textPrimary: "text-primary",
      textSecondary: "text-secondary",
      borderSubtle: "border-subtle",
    };
    for (const [key, stitchKey] of Object.entries(mirror)) {
      const value = DESIGN_TOKENS[key as keyof typeof DESIGN_TOKENS];
      expect(norm(value), `${key} mirror`).toBe(norm(stitch.colors[stitchKey] ?? ""));
    }
    expect(norm(theme["color-surface-base"] ?? "")).toBe(norm(DESIGN_TOKENS.surfaceBase));
    expect(norm(theme["color-primary"] ?? "")).toBe(norm(DESIGN_TOKENS.primary));
    expect(norm(theme["color-text-primary"] ?? "")).toBe(norm(DESIGN_TOKENS.textPrimary));
    expect(norm(theme["color-text-secondary"] ?? "")).toBe(
      norm(DESIGN_TOKENS.textSecondary),
    );
    expect(norm(theme["color-border-subtle"] ?? "")).toBe(
      norm(DESIGN_TOKENS.borderSubtle),
    );
  });
});

describe("three fonts via next/font/google", () => {
  function callSource(fn: string): string {
    const match = new RegExp(`${fn}\\(\\{[\\s\\S]*?\\}\\)`).exec(layoutSource);
    if (!match) throw new Error(`layout.tsx does not call ${fn}(...)`);
    return match[0];
  }

  it("imports Manrope, JetBrains Mono and Playfair Display from next/font/google", () => {
    expect(layoutSource).toMatch(
      /import\s*{\s*JetBrains_Mono,\s*Manrope,\s*Playfair_Display\s*}\s*from\s*"next\/font\/google"/,
    );
  });

  it("configures Manrope 400/600/700/800, JetBrains Mono 500/600 and Playfair 500 italic", () => {
    const manrope = callSource("Manrope");
    expect(manrope).toContain('weight: ["400", "600", "700", "800"]');
    expect(manrope).toContain('variable: "--font-manrope"');
    expect(manrope).toContain('subsets: ["latin"]');

    const mono = callSource("JetBrains_Mono");
    expect(mono).toContain('weight: ["500", "600"]');
    expect(mono).toContain('variable: "--font-jetbrains-mono"');
    expect(mono).toContain('subsets: ["latin"]');

    const playfair = callSource("Playfair_Display");
    expect(playfair).toContain('weight: ["500"]');
    expect(playfair).toContain('style: ["italic"]');
    expect(playfair).toContain('variable: "--font-playfair"');
    expect(playfair).toContain('subsets: ["latin"]');
  });

  it("applies all three font variables to the root body", () => {
    expect(layoutSource).toMatch(
      /\$\{manrope\.variable\} \$\{jetbrainsMono\.variable\} \$\{playfair\.variable\}/,
    );
  });
});

describe("tokens only in theme.css", () => {
  const TOKEN_FILES = new Set(["src/app/theme.css", "src/shared/lib/design-tokens.ts"]);
  const HEX = /#[0-9a-fA-F]{3,8}\b/g;

  function sourceFiles(dir: string): string[] {
    const files: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        files.push(...sourceFiles(full));
      } else if (/\.(ts|tsx|css)$/.test(entry) && !entry.endsWith(".test.ts")) {
        files.push(full);
      }
    }
    return files;
  }

  it("has zero hex literals in components, styles or app code outside the token files", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(join(ROOT, "src"))) {
      const rel = relative(ROOT, file).split("\\").join("/");
      if (TOKEN_FILES.has(rel)) continue;
      const matches = readFileSync(file, "utf8").match(HEX);
      if (matches) offenders.push(`${rel}: ${matches.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });
});
