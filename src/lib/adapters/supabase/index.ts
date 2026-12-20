import type { Repositories } from "@/lib/domain/ports";
import { SupabaseAiRepo } from "./ai";
import { SupabaseAreaRepo } from "./areas";
import { SupabaseContentRepo } from "./content";
import type { RepoClient } from "./errors";
import { SupabaseGamificationRepo } from "./gamification";
import { SupabaseIdeaRepo } from "./ideas";
import { SupabaseInboxRepo } from "./inbox";
import { SupabaseInsightsRepo } from "./insights";
import { SupabaseMcpRepo } from "./mcp";
import { SupabasePlanRepo } from "./plans";
import { SupabaseReviewRepo } from "./reviews";
import { SupabaseTaskRepo } from "./tasks";

export { SupabaseAdapterError } from "./errors";

/**
 * Builds the repository set over one Supabase client. Pass an authenticated
 * server client so RLS (`owner_id = auth.uid()`) scopes every query to the
 * signed-in owner; pass the service-role client only for trusted server jobs.
 */
export function createSupabaseRepos(client: RepoClient): Repositories {
  return {
    tasks: new SupabaseTaskRepo(client),
    areas: new SupabaseAreaRepo(client),
    ideas: new SupabaseIdeaRepo(client),
    inbox: new SupabaseInboxRepo(client),
    plans: new SupabasePlanRepo(client),
    content: new SupabaseContentRepo(client),
    reviews: new SupabaseReviewRepo(client),
    gamification: new SupabaseGamificationRepo(client),
    insights: new SupabaseInsightsRepo(client),
    ai: new SupabaseAiRepo(client),
    mcp: new SupabaseMcpRepo(client),
  };
}
