import { connection } from "next/server";
import { checkDatabase } from "@/lib/server/health";

/**
 * `GET /api/health` — liveness + database probe. Always dynamic (`connection()`
 * opts out of prerendering under `cacheComponents`), 200 with `{ ok: true, db:
 * "ok" }` when Supabase answers, 503 otherwise.
 */
export async function GET(): Promise<Response> {
  await connection();
  const db = await checkDatabase();
  const ok = db === "ok";
  return Response.json(
    { ok, db },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
