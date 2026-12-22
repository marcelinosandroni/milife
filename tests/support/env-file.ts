import { existsSync, readFileSync } from "node:fs";

/**
 * Minimal `.env` loader shared by the test runners (`vitest.config.ts` and
 * `playwright.config.ts`).
 *
 * Without it a plain `pnpm test` on a machine that HAS `.env.local` silently
 * skips every live Supabase suite (26 tests) because the variables never reach
 * `process.env` — the run looks green while proving nothing. CI already exports
 * the same names, and existing values win so a local `.env.local` can never
 * override the job environment.
 *
 * Returns the number of variables applied (0 when the file is absent).
 */
export type EnvTarget = Record<string, string | undefined>;

export function loadEnvFile(filePath: string, target: EnvTarget = process.env): number {
  if (!existsSync(filePath)) {
    return 0;
  }
  let applied = 0;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    const name = match?.[1];
    if (!name || target[name] !== undefined) continue;
    let value = match?.[2] ?? "";
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    target[name] = value;
    applied += 1;
  }
  return applied;
}
