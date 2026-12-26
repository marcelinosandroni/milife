/**
 * MCP audit helpers — pure sanitizer + result summarizer for `audit_log`.
 *
 * Every MCP call writes one `audit_log` row with `dry_run` and a
 * `result_summary` built here. The summary never stores secrets:
 *   - credential-looking keys (token/secret/key/password/authorization/
 *     credential) are replaced with `[REDACTED]`;
 *   - bearer credentials and `mlf_`/`mm_` tokens are scrubbed from strings;
 *   - strings are truncated to 200 chars, arrays capped at 20 items and
 *     recursion at 6 levels;
 *   - if the sanitized payload is still longer than 1500 chars, only its
 *     shape is kept (`[OMITTED n chars]` / `[OMITTED n items]`).
 */

export const MAX_STRING_LENGTH = 200;
export const MAX_ARRAY_ITEMS = 20;
export const MAX_DEPTH = 6;
export const MAX_RESULT_LENGTH = 1500;
export const MAX_RESULT_FIELD_LENGTH = 200;

export const REDACTED = "[REDACTED]";

const SENSITIVE_KEY_RE = /(token|secret|key|password|authorization|credential)/i;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const MCP_TOKEN_RE = /\b(?:mlf|mm)_[A-Za-z0-9_-]{8,}\b/g;

/** Scrubs bearer/mlf_/mm_ tokens from free text and truncates to `max`. */
export function scrubText(value: string, max: number = MAX_STRING_LENGTH): string {
  const scrubbed = value
    .replace(BEARER_RE, `Bearer ${REDACTED}`)
    .replace(MCP_TOKEN_RE, REDACTED);
  if (scrubbed.length <= max) return scrubbed;
  if (max <= 3) return scrubbed.slice(0, Math.max(0, max));
  return `${scrubbed.slice(0, max - 3)}...`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return "[TRUNCATED_DEPTH]";
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return scrubText(value);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return value.toString();

  if (Array.isArray(value)) {
    const capped = value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(item, depth + 1));
    const extra = value.length - capped.length;
    if (extra > 0) capped.push(`[+${extra} more]`);
    return capped;
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value)) {
      if (raw === undefined) continue;
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = REDACTED;
        continue;
      }
      out[key] = sanitizeValue(raw, depth + 1);
    }
    return out;
  }

  return null;
}

/**
 * Returns a small JSON-safe summary of a tool result (`result_summary`
 * column): sanitized, truncated and shape-preserving for oversized payloads.
 */
export function summarizeResult(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  const sanitized = sanitizeValue(value, 0);
  if (!isPlainObject(sanitized)) return { value: sanitized };
  const serialized = JSON.stringify(sanitized);
  if (serialized.length <= MAX_RESULT_LENGTH) return sanitized;

  const out: Record<string, unknown> = {
    _truncated: `[OMITTED ${serialized.length} chars]`,
  };
  for (const [key, item] of Object.entries(sanitized)) {
    const entryJson = JSON.stringify(item) ?? "";
    if (entryJson.length <= MAX_RESULT_FIELD_LENGTH) {
      out[key] = item;
    } else if (Array.isArray(item)) {
      out[key] = `[OMITTED ${item.length} items]`;
    } else {
      out[key] = `[OMITTED ${entryJson.length} chars]`;
    }
  }
  return out;
}
