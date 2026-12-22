#!/usr/bin/env node
/**
 * Colour-token gate: every colour literal in `src/` must live in the token
 * files. `src/app/theme.css` is the source of truth; `design-tokens.ts` is the
 * parity-tested TS mirror for Satori/manifest (no CSS at render time).
 *
 * Prints one verdict line, or the offending file:line hits and exits 1.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = "src";
const ALLOWED = new Set(["src/app/theme.css", "src/shared/lib/design-tokens.ts"]);
const EXTENSIONS = [".ts", ".tsx", ".css", ".js", ".mjs"];
const PATTERN = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\s*\(/g;

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (EXTENSIONS.some((ext) => path.endsWith(ext))) out.push(path);
  }
  return out;
}

const files = walk(ROOT).map((path) => relative(".", path).replaceAll("\\", "/"));
const hits = [];
for (const file of files) {
  if (ALLOWED.has(file)) continue;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const match of line.matchAll(PATTERN)) {
      hits.push(`${file}:${index + 1}: ${match[0]}`);
    }
  });
}

if (hits.length > 0) {
  console.error(`audit:colors FAIL — ${hits.length} colour literal(s) outside tokens:`);
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}

console.log(
  `audit:colors ok — 0 colour literals outside tokens (${files.length} files scanned)`,
);
