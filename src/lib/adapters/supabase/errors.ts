/** PostgREST error normalization for every Supabase adapter. */

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase client without generated Database types. Schema is selected at
 * runtime (`db: { schema }`), so the schema generic stays open.
 */
// biome-ignore lint/suspicious/noExplicitAny: supabase-js generic defaults to any without generated Database types
export type RepoClient = SupabaseClient<any, any, any, any, any>;

export interface SupabaseErrorLike {
  message: string;
  code?: string | null;
  details?: string | null;
  hint?: string | null;
}

export class SupabaseAdapterError extends Error {
  readonly table: string;
  readonly operation: string;
  readonly code: string | null;

  constructor(table: string, operation: string, cause: SupabaseErrorLike) {
    const code = cause.code ? ` (${cause.code})` : "";
    super(`${table}.${operation} failed: ${cause.message}${code}`);
    this.name = "SupabaseAdapterError";
    this.table = table;
    this.operation = operation;
    this.code = cause.code ?? null;
  }
}

export interface PostgrestResult<T> {
  data: T;
  error: SupabaseErrorLike | null;
}

export function assertNoError(
  result: PostgrestResult<unknown>,
  table: string,
  operation: string,
): void {
  if (result.error) {
    throw new SupabaseAdapterError(table, operation, result.error);
  }
}

const failIfError = assertNoError;

/** Unwraps a single-row result; throws when the row is missing or on error. */
export function unwrap<T>(
  result: PostgrestResult<T | null>,
  table: string,
  operation: string,
): T {
  failIfError(result, table, operation);
  if (result.data === null) {
    throw new SupabaseAdapterError(table, operation, {
      message: "no row returned",
      code: null,
    });
  }
  return result.data;
}

/** Unwraps a maybe-single result; `null` means "not found", errors still throw. */
export function unwrapMaybe<T>(
  result: PostgrestResult<T | null>,
  table: string,
  operation: string,
): T | null {
  failIfError(result, table, operation);
  return result.data;
}

/** Unwraps a list result; `null` data becomes an empty list. */
export function unwrapList<T>(
  result: PostgrestResult<T[] | null>,
  table: string,
  operation: string,
): T[] {
  failIfError(result, table, operation);
  return result.data ?? [];
}
