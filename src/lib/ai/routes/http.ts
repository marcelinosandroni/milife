import { z } from "zod";
import { AiProviderError } from "../provider";
import { AI_ROUTE_BODY_MAX_BYTES } from "./schemas";

/** HTTP plumbing shared by the AI route handlers. No `next/*` import: testable in node. */

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
} as const;

export const jsonResponse = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });

export const errorResponse = (
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response => jsonResponse(status, { error, ...extra }, headers);

const fieldIssues = (error: z.ZodError): Record<string, string> => {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "body";
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
};

export const validationErrorResponse = (error: z.ZodError): Response =>
  errorResponse(400, "invalid_request", { fields: fieldIssues(error) });

export type BodyReadResult =
  | { ok: true; value: unknown }
  | { ok: false; response: Response };

/** Reads a JSON body with a byte cap; `allowEmpty` treats a blank body as `{}`. */
export const readJsonBody = async (
  request: Request,
  options: { allowEmpty?: boolean } = {},
): Promise<BodyReadResult> => {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > AI_ROUTE_BODY_MAX_BYTES) {
    return { ok: false, response: errorResponse(413, "payload_too_large") };
  }
  const text = await request.text();
  if (text.length > AI_ROUTE_BODY_MAX_BYTES) {
    return { ok: false, response: errorResponse(413, "payload_too_large") };
  }
  if (text.trim().length === 0) {
    return options.allowEmpty
      ? { ok: true, value: {} }
      : { ok: false, response: errorResponse(400, "invalid_json") };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, response: errorResponse(400, "invalid_json") };
  }
};

/**
 * Maps a thrown error to a safe response. Provider messages and stack traces
 * never reach the client: only a stable error code and HTTP status.
 */
export const routeErrorResponse = (error: unknown): Response => {
  if (error instanceof AiProviderError) {
    switch (error.code) {
      case "invalid_config":
        return errorResponse(503, "provider_unavailable");
      case "timeout":
        return errorResponse(504, "provider_timeout");
      case "invalid_json":
      case "invalid_response":
        return errorResponse(502, "provider_invalid_response");
      default:
        return errorResponse(502, "provider_error");
    }
  }
  if (error instanceof z.ZodError) {
    return errorResponse(502, "provider_invalid_response");
  }
  return errorResponse(500, "internal_error");
};
