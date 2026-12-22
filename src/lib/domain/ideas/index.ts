import { err, type Id, ok, type Result, toCalendarDate, type XpEvent } from "../kernel";

export const IDEA_KINDS = ["produto", "conteudo", "carreira", "estudo", "outro"] as const;
export type IdeaKind = (typeof IDEA_KINDS)[number];

export const IDEA_STATUSES = ["incubating", "promoted", "tasked", "archived"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export interface Idea {
  id: Id;
  ownerId: Id;
  title: string;
  body: string;
  areaId: Id | null;
  kind: IdeaKind;
  status: IdeaStatus;
  createdAt: Date;
}

export interface NewIdea {
  id: Id;
  ownerId: Id;
  title: string;
  body?: string | null;
  areaId?: Id | null;
  kind?: IdeaKind;
  createdAt: Date;
}

export type IdeaError =
  | { code: "title_required" }
  | { code: "idea_already_resolved"; status: IdeaStatus };

/** Plan §6: promoting an idea to project or task awards `idea_promoted` +15. */
export const IDEA_PROMOTED_XP = 15;

export function createIdea(input: NewIdea): Result<Idea, IdeaError> {
  const title = input.title.trim();
  if (title.length === 0) {
    return err({ code: "title_required" });
  }
  return ok({
    id: input.id,
    ownerId: input.ownerId,
    title,
    body: input.body?.trim() ?? "",
    areaId: input.areaId ?? null,
    kind: input.kind ?? "outro",
    status: "incubating",
    createdAt: input.createdAt,
  });
}

export type IdeaPromotionTarget = "project" | "task";

export interface IdeaPromotion {
  idea: Idea;
  /** XP event for the application to persist through its port. */
  events: XpEvent[];
}

/**
 * Turns an incubating idea into a project (`promoted`) or a task (`tasked`).
 * Any other status is already resolved and cannot be promoted again.
 */
export function promoteIdea(
  idea: Idea,
  target: IdeaPromotionTarget,
  now: Date,
): Result<IdeaPromotion, IdeaError> {
  if (idea.status !== "incubating") {
    return err({ code: "idea_already_resolved", status: idea.status });
  }
  const status: IdeaStatus = target === "project" ? "promoted" : "tasked";
  return ok({
    idea: { ...idea, status },
    events: [
      {
        kind: "idea_promoted",
        points: IDEA_PROMOTED_XP,
        refId: idea.id,
        onDate: toCalendarDate(now),
      },
    ],
  });
}

export function promoteIdeaToProject(
  idea: Idea,
  now: Date,
): Result<IdeaPromotion, IdeaError> {
  return promoteIdea(idea, "project", now);
}

export function promoteIdeaToTask(
  idea: Idea,
  now: Date,
): Result<IdeaPromotion, IdeaError> {
  return promoteIdea(idea, "task", now);
}

/** Archives an incubating idea. No XP is awarded for discarding an idea. */
export function archiveIdea(idea: Idea): Result<Idea, IdeaError> {
  if (idea.status !== "incubating") {
    return err({ code: "idea_already_resolved", status: idea.status });
  }
  return ok({ ...idea, status: "archived" });
}

export interface IdeaConversion {
  total: number;
  incubating: number;
  promoted: number;
  tasked: number;
  archived: number;
  /** `promoted + tasked`: ideas that became something. */
  converted: number;
  /** `converted / total` as a rounded percentage in 0..100; 0 with no ideas. */
  rate: number;
}

/** Incubation conversion metrics (screen 10: "Taxa de conversão de ideias 22%"). */
export function ideaConversion(ideas: readonly Pick<Idea, "status">[]): IdeaConversion {
  const count = (status: IdeaStatus): number =>
    ideas.filter((idea) => idea.status === status).length;
  const total = ideas.length;
  const incubating = count("incubating");
  const promoted = count("promoted");
  const tasked = count("tasked");
  const archived = count("archived");
  const converted = promoted + tasked;
  return {
    total,
    incubating,
    promoted,
    tasked,
    archived,
    converted,
    rate: total === 0 ? 0 : Math.round((converted / total) * 100),
  };
}
