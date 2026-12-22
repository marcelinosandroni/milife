import { createHash } from "node:crypto";
import { E2E_RUN_NAMESPACE } from "./session";

/**
 * Deterministic uuid derived from the current E2E run namespace and a key.
 * Shared fixtures used literal uuids across every run; concurrent CI runs then
 * upserted and deleted each other's rows on primary key. Hashing the run
 * namespace keeps ids stable inside a run (seed, cleanup and assertions agree)
 * while staying unique across concurrent runs.
 */
export function runScopedId(key: string): string {
  const hex = createHash("sha1")
    .update(`milife-e2e:${E2E_RUN_NAMESPACE}:${key}`)
    .digest("hex");
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
