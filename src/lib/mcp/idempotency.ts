/**
 * MCP write idempotency helpers — canonical payload hash + conflict error.
 *
 * The stored `request_hash` is `sha256(canonicalJson(domainArgs))`, where
 * `domainArgs` are the parsed tool arguments WITHOUT the write envelope
 * (`idempotency_key`, `dry_run`). Canonical JSON sorts object keys
 * recursively, so key order never changes the hash.
 *
 * Same (token, key) + same hash replays the stored response. Same key with a
 * different hash answers HTTP 409 with JSON-RPC error `-32009`.
 */

import { createHash } from "node:crypto";

/** JSON-RPC error code for an idempotency key reused with another payload. */
export const IDEMPOTENCY_CONFLICT_ERROR_CODE = -32009;

/** HTTP status for an idempotency conflict. */
export const IDEMPOTENCY_CONFLICT_STATUS = 409;

export class IdempotencyConflictError extends Error {
  readonly code = IDEMPOTENCY_CONFLICT_ERROR_CODE;
  readonly status = IDEMPOTENCY_CONFLICT_STATUS;

  constructor(message: string) {
    super(message);
    this.name = "IdempotencyConflictError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const item = value[key];
      if (item === undefined) continue;
      out[key] = canonicalize(item);
    }
    return out;
  }
  return value;
}

/** Deterministic JSON: recursively sorted object keys, undefined omitted. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

/** sha256 hex of the canonical JSON of the domain args. */
export function hashPayload(args: unknown): string {
  return createHash("sha256").update(canonicalJson(args), "utf8").digest("hex");
}
