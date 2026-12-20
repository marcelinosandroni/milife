import "server-only";
import { createSupabaseRepos } from "@/lib/adapters/supabase";
import { createAiProvider } from "@/lib/ai/factory";
import type { AiRouteContextResolver } from "@/lib/ai/routes/context";
import { createSupabaseUserClient } from "./supabase";
import { extractSupabaseAccessToken } from "./supabase-cookie";

/**
 * Default context for the AI routes: resolves the signed-in owner from the
 * Supabase session cookie, scopes the repositories to that user's JWT (RLS)
 * and picks the AI provider from env — the OpenAI-compatible one when
 * configured, the offline deterministic one otherwise.
 */
export const resolveAiRouteContext: AiRouteContextResolver = async (request) => {
  const accessToken = extractSupabaseAccessToken(request.headers.get("cookie"));
  if (!accessToken) return null;

  const client = createSupabaseUserClient(accessToken);
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data.user) return null;

  return {
    ownerId: data.user.id,
    repos: createSupabaseRepos(client),
    provider: createAiProvider(process.env),
    now: new Date(),
  };
};
