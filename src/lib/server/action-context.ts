import "server-only";
import {
  createServerAuthClient,
  requireUser,
  UnauthorizedError,
} from "@/shared/server/auth";
import { createRepos, type Repositories } from "./repos";
import { createSupabaseUserClient } from "./supabase";

/**
 * Everything a Server Action needs after authentication: the allowlisted owner
 * id, repositories bound to that owner's access token (RLS applies), and one
 * timestamp shared by the domain transitions.
 */
export interface ActionContext {
  userId: string;
  repos: Repositories;
  now: Date;
}

export async function createActionContext(): Promise<ActionContext> {
  const user = await requireUser();

  const supabase = await createServerAuthClient();
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (error || !accessToken) {
    throw new UnauthorizedError("UNAUTHORIZED");
  }

  return {
    userId: user.id,
    repos: createRepos(createSupabaseUserClient(accessToken)),
    now: new Date(),
  };
}
