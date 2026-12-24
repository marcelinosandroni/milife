import { randomUUID } from "node:crypto";
import { parseCapture } from "@/lib/domain/capture";
import { FIXED_ACTION_XP, xpEventFor } from "@/lib/domain/gamification";
import { createIdea } from "@/lib/domain/ideas";
import {
  type CalendarDate,
  err,
  type Id,
  ok,
  type Result,
  toCalendarDate,
} from "@/lib/domain/kernel";
import type { InboxItem, Repositories } from "@/lib/domain/ports";
import { createTask, type Energy, type Priority } from "@/lib/domain/tasks";

export const TRIAGE_TARGETS = ["task", "idea", "archive"] as const;
export type TriageTarget = (typeof TRIAGE_TARGETS)[number];

export type TriageRepos = Pick<
  Repositories,
  "inbox" | "areas" | "tasks" | "ideas" | "gamification"
>;

export interface TriageCommand {
  ownerId: Id;
  inboxItemId: Id;
  target: TriageTarget;
  /**
   * Overrides the item's own area. Must be one of the owner's areas; `null`
   * clears it. Omitted keeps `item.areaId`.
   */
  areaId?: Id | null;
  priority?: Priority | null;
  energy?: Energy;
  dueOn?: CalendarDate | null;
}

export interface TriageOutcome {
  item: InboxItem;
  createdId: Id | null;
  /** Effective area of the created task/idea (override or inherited). */
  areaId: Id | null;
  title: string;
  xp: number;
}

export type TriageFailure =
  | { code: "not_found"; detail: "inbox_item_not_found" }
  | { code: "domain_error"; detail: string };

/**
 * Shared triage rule for the inbox: turns one pending item into a task, an
 * incubating idea or strips it to archived. Used by the `/inbox` Server
 * Action and the MCP `triage_inbox` tool, so both enforce the same ownership,
 * pending check, area override validation, +2 XP and side-effect order.
 *
 * `dryRun` validates every rule (ownership, pending status, area override,
 * domain builders) and returns the planned item without writing anything.
 */
export async function triageInboxItem(
  repos: TriageRepos,
  command: TriageCommand,
  now: Date,
  options: { dryRun?: boolean } = {},
): Promise<Result<TriageOutcome, TriageFailure>> {
  const dryRun = options.dryRun === true;
  const item = await repos.inbox.findById(command.inboxItemId);
  // MCP runs on the service role, so ownership is checked here explicitly.
  if (!item || item.ownerId !== command.ownerId) {
    return err({ code: "not_found", detail: "inbox_item_not_found" });
  }
  if (item.status !== "pending") {
    return err({ code: "domain_error", detail: "inbox_item_not_pending" });
  }

  let areaId: Id | null = command.areaId !== undefined ? command.areaId : item.areaId;
  if (command.areaId !== undefined && command.areaId !== null) {
    const area = await repos.areas.findById(command.areaId);
    if (!area || area.ownerId !== command.ownerId) {
      return err({ code: "domain_error", detail: "area_not_found" });
    }
    areaId = area.id;
  }

  const derived = titleFromRaw(item.rawText, now);
  let createdId: Id | null = null;

  if (command.target === "task") {
    const result = createTask(
      {
        id: randomUUID(),
        ownerId: command.ownerId,
        title: derived.title,
        areaId,
        energy: command.energy ?? derived.energy ?? undefined,
        priority: command.priority ?? null,
        dueOn: command.dueOn === undefined ? derived.dueOn : command.dueOn,
      },
      now,
    );
    if (!result.ok) {
      return err({ code: "domain_error", detail: result.error.code });
    }
    if (!dryRun) {
      const saved = await repos.tasks.create(result.value);
      createdId = saved.id;
    }
  } else if (command.target === "idea") {
    const result = createIdea({
      id: randomUUID(),
      ownerId: command.ownerId,
      title: derived.title,
      areaId,
      createdAt: now,
    });
    if (!result.ok) {
      return err({ code: "domain_error", detail: result.error.code });
    }
    if (!dryRun) {
      const saved = await repos.ideas.create(result.value);
      createdId = saved.id;
    }
  }

  const resolvedAreaId = areaId;
  const plannedItem: InboxItem = {
    ...item,
    status: command.target === "archive" ? "archived" : "triaged",
    triagedKind:
      command.target === "task" || command.target === "idea" ? command.target : null,
    triagedId: createdId,
    triagedAt: now,
  };

  if (dryRun) {
    return ok({
      item: plannedItem,
      createdId: null,
      areaId: resolvedAreaId,
      title: derived.title,
      xp: 0,
    });
  }

  const savedItem = await repos.inbox.save(plannedItem);
  await repos.gamification.record(
    [xpEventFor({ kind: "triage" }, toCalendarDate(now), savedItem.id)],
    command.ownerId,
  );

  return ok({
    item: savedItem,
    createdId,
    areaId: resolvedAreaId,
    title: derived.title,
    xp: FIXED_ACTION_XP.triage,
  });
}

function titleFromRaw(
  rawText: string,
  now: Date,
): { title: string; energy: Energy | null; dueOn: CalendarDate | null } {
  const draft = parseCapture(rawText, now);
  if (!draft.ok) return { title: rawText, energy: null, dueOn: null };
  const text = draft.value.text.trim();
  return {
    title: text.length > 0 ? text : rawText,
    energy: draft.value.energy,
    dueOn: draft.value.dueOn,
  };
}
