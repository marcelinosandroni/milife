import type { Id } from "../../domain/kernel";
import type { Repositories } from "../../domain/ports";
import type { AiProvider } from "../provider";

/** The repository group the AI routes read and write through. */
export type AiRouteRepos = Pick<
  Repositories,
  "tasks" | "ideas" | "content" | "reviews" | "gamification" | "ai"
>;

/**
 * Per-request dependencies of an AI route: who is acting, which repositories
 * scope their data, which provider answers and what time it is.
 */
export interface AiRouteContext {
  ownerId: Id;
  repos: AiRouteRepos;
  provider: AiProvider;
  now: Date;
}

/** Returns the context for a signed-in owner, or `null` when unauthenticated. */
export type AiRouteContextResolver = (request: Request) => Promise<AiRouteContext | null>;
