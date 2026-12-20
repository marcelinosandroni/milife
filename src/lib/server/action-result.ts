import { z } from "zod";

/** Serializable envelope every Server Action returns. Actions return errors, never throw. */
export type ActionErrorCode =
  | "unauthorized"
  | "forbidden"
  | "invalid_input"
  | "not_found"
  | "domain_error"
  | "unexpected";

export interface ActionError {
  code: ActionErrorCode;
  /** Stable domain/error code for the UI to map to localized copy. */
  detail?: string;
  fieldErrors?: Record<string, string[]>;
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export const actionOk = <T>(data: T): ActionResult<T> => ({ ok: true, data });

export function actionFailure(error: ActionError): ActionResult<never> {
  return { ok: false, error };
}

export function actionInvalid(error: z.ZodError): ActionResult<never> {
  return {
    ok: false,
    error: { code: "invalid_input", fieldErrors: z.flattenError(error).fieldErrors },
  };
}

function errorCode(cause: unknown): string | null {
  if (typeof cause !== "object" || cause === null) return null;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

export function actionUnexpected(cause: unknown): ActionResult<never> {
  const code = errorCode(cause);
  if (code === "UNAUTHORIZED") return actionFailure({ code: "unauthorized" });
  if (code === "FORBIDDEN") return actionFailure({ code: "forbidden" });
  return actionFailure({ code: "unexpected" });
}
