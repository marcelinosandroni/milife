import { z } from "zod";

/**
 * Single-user sign-in allowlist.
 *
 * `MILIFE_ALLOWED_EMAILS` (comma-separated) wins when it yields at least one
 * valid address; otherwise the caller falls back to `milife.allowed_emails`.
 * Malformed entries are dropped and an empty allowlist denies everyone: the
 * rule fails closed, never open.
 */
export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());

/** Lowercased, trimmed email — or null when the input is not an email. */
export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const parsed = EmailSchema.safeParse(email);
  return parsed.success ? parsed.data : null;
}

/** Parse a comma/whitespace separated allowlist, dropping invalid entries. */
export function parseAllowedEmails(raw: string | undefined): readonly string[] {
  if (!raw) return [];
  const allowed = new Set<string>();
  for (const token of raw.split(/[,\s]+/)) {
    const normalized = normalizeEmail(token);
    if (normalized) allowed.add(normalized);
  }
  return [...allowed];
}

/** True only when the email is a valid address and exactly matches the allowlist. */
export function isEmailAllowed(email: unknown, allowlist: readonly string[]): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return allowlist.some((entry) => normalizeEmail(entry) === normalized);
}

export interface AllowlistSources {
  envRaw: string | undefined;
  loadFromTable: () => Promise<readonly string[]>;
}

/** Env first; when empty, the `allowed_emails` table; any failure closes the door. */
export async function resolveAllowedEmails(
  sources: AllowlistSources,
): Promise<readonly string[]> {
  const fromEnv = parseAllowedEmails(sources.envRaw);
  if (fromEnv.length > 0) return fromEnv;

  try {
    const rows = await sources.loadFromTable();
    return parseAllowedEmails(rows.join(","));
  } catch {
    return [];
  }
}
