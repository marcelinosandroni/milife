/**
 * MCP write tools (scope `write`): `capture`, `complete_task`, `create_idea`,
 * `create_task`, `update_task`, `postpone_task`, `triage_inbox`, `log_habit`,
 * `create_habit`.
 *
 * Every tool requires an `idempotency_key`: the first successful call stores
 * its response in `audit_log` (with the key) and a retry with the same key
 * replays that response instead of repeating the effect. `dry_run: true`
 * validates input + domain rules and writes nothing at all (no inbox item,
 * no idea, no task change, no XP, no idempotency claim). Domain effects reuse
 * the same pure domain functions and achievement helper as the Server Actions.
 *
 * Transports stay thin: the MCP core already enforces scope and writes one
 * request audit row per call; these handlers add the idempotent business row.
 */

import { randomUUID } from "node:crypto";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { type Area, resolveAreaRef } from "@/lib/domain/areas";
import { parseCapture } from "@/lib/domain/capture";
import {
  COMEBACK_POSTPONE_THRESHOLD,
  FIXED_ACTION_XP,
  xpEventFor,
} from "@/lib/domain/gamification";
import {
  createHabit as createHabitDomain,
  HABIT_CADENCES,
  type Habit,
  habitSlug,
  logHabit as logHabitDomain,
} from "@/lib/domain/habits";
import { createIdea } from "@/lib/domain/ideas";
import { toCalendarDate } from "@/lib/domain/kernel";
import type { AuditEntry, McpToken, Repositories } from "@/lib/domain/ports";
import { AreaSlugSchema, CalendarDateSchema } from "@/lib/domain/schemas";
import {
  completeTask as completeTaskDomain,
  createTask as createTaskDomain,
  ENERGIES,
  PRIORITIES,
  postponeTask as postponeTaskDomain,
  type Task,
  type TaskPatch,
  updateTask as updateTaskDomain,
} from "@/lib/domain/tasks";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { triageInboxItem } from "@/lib/server/inbox-triage";
import { summarizeResult } from "./audit";
import { hashPayload, IdempotencyConflictError } from "./idempotency";
import type { McpToolDefinition } from "./server";

export type WriteToolRepos = Pick<
  Repositories,
  "inbox" | "areas" | "tasks" | "ideas" | "content" | "gamification" | "mcp"
>;

export interface WriteToolDeps {
  repos: WriteToolRepos;
  now?: () => Date;
}

export interface WriteToolError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

type WriteSuccess = { ok: true; dryRun: boolean; replayed: boolean } & Record<
  string,
  unknown
>;
type WriteOutcome = WriteSuccess | { ok: false; error: WriteToolError };

const TOOL_NAMES = {
  capture: "capture",
  completeTask: "complete_task",
  createIdea: "create_idea",
  createTask: "create_task",
  updateTask: "update_task",
  postponeTask: "postpone_task",
  triageInbox: "triage_inbox",
  logHabit: "log_habit",
  createHabit: "create_habit",
} as const;

const IdempotencyKeySchema = z.string().trim().min(1).max(200);
const DryRunSchema = z.boolean().optional().default(false);

const CaptureToolSchema = z.object({
  text: z.string().trim().min(1),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const CompleteTaskToolSchema = z.object({
  task_id: z.uuid(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const CreateIdeaToolSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(4000).optional(),
  area_slug: AreaSlugSchema.optional(),
  kind: z.enum(["produto", "conteudo", "carreira", "estudo", "outro"]).optional(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const CreateTaskToolSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    area_id: z.uuid().optional(),
    area_path: z.string().trim().min(1).max(160).optional(),
    energy: z.enum(ENERGIES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    due_on: CalendarDateSchema.optional(),
    note: z.string().max(4000).optional(),
    idempotency_key: IdempotencyKeySchema,
    dry_run: DryRunSchema,
  })
  .refine((value) => !(value.area_id !== undefined && value.area_path !== undefined), {
    message: "Provide at most one of area_id or area_path",
  });

const UpdateTaskToolSchema = z
  .object({
    task_id: z.uuid(),
    title: z.string().trim().min(1).max(200).optional(),
    note: z.string().max(4000).nullable().optional(),
    area_id: z.uuid().nullable().optional(),
    area_path: z.string().trim().min(1).max(160).nullable().optional(),
    energy: z.enum(ENERGIES).optional(),
    priority: z.enum(PRIORITIES).nullable().optional(),
    due_on: CalendarDateSchema.nullable().optional(),
    idempotency_key: IdempotencyKeySchema,
    dry_run: DryRunSchema,
  })
  .refine((value) => !(value.area_id !== undefined && value.area_path !== undefined), {
    message: "Provide at most one of area_id or area_path",
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.note !== undefined ||
      value.area_id !== undefined ||
      value.area_path !== undefined ||
      value.energy !== undefined ||
      value.priority !== undefined ||
      value.due_on !== undefined,
    { message: "Provide at least one field to update" },
  );

const PostponeTaskToolSchema = z.object({
  task_id: z.uuid(),
  due_on: CalendarDateSchema.nullable().optional(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const TriageInboxToolSchema = z
  .object({
    inbox_item_id: z.uuid(),
    target: z.enum(["task", "idea", "archive"]),
    area_id: z.uuid().optional(),
    area_path: z.string().trim().min(1).max(160).optional(),
    priority: z.enum(PRIORITIES).optional(),
    energy: z.enum(ENERGIES).optional(),
    due_on: CalendarDateSchema.optional(),
    idempotency_key: IdempotencyKeySchema,
    dry_run: DryRunSchema,
  })
  .refine((value) => !(value.area_id !== undefined && value.area_path !== undefined), {
    message: "Provide at most one of area_id or area_path",
  });

/**
 * `habit_id` (uuid) or `habit_slug` (slug of the habit name, e.g.
 * `ler-30-min`) — exactly one. Habits have no slug column, so the slug is
 * resolved against the owner's own habits.
 */
const LogHabitToolSchema = z
  .object({
    habit_id: z.uuid().optional(),
    habit_slug: z.string().trim().min(1).max(120).optional(),
    on_date: CalendarDateSchema.optional(),
    idempotency_key: IdempotencyKeySchema,
    dry_run: DryRunSchema,
  })
  .refine(
    (value) => (value.habit_id !== undefined) !== (value.habit_slug !== undefined),
    {
      message: "Provide exactly one of habit_id or habit_slug",
    },
  );

const CreateHabitToolSchema = z.object({
  title: z.string().trim().min(1).max(200),
  area_slug: AreaSlugSchema.optional(),
  cadence: z.enum(HABIT_CADENCES).optional().default("daily"),
  target_per_week: z.number().int().min(1).max(7).optional(),
  idempotency_key: IdempotencyKeySchema,
  dry_run: DryRunSchema,
});

const idempotencyProperty = {
  type: "string",
  description:
    "Caller-chosen unique key for this write. A retry with the same key returns the first result without repeating it.",
} as const;

const dryRunProperty = {
  type: "boolean",
  description: "Validate the call and return the plan without persisting anything.",
} as const;

const captureInputSchema = {
  type: "object",
  properties: {
    text: {
      type: "string",
      description:
        "One-line capture. Grammar: #area, !alta|!media|!baixa, /hoje|/amanha|/semana.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["text", "idempotency_key"],
} satisfies Tool["inputSchema"];

const completeTaskInputSchema = {
  type: "object",
  properties: {
    task_id: { type: "string", description: "UUID of the task to complete." },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["task_id", "idempotency_key"],
} satisfies Tool["inputSchema"];

const createIdeaInputSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Idea title." },
    body: { type: "string", description: "Optional longer description." },
    area_slug: { type: "string", description: "Optional area slug to link the idea to." },
    kind: {
      type: "string",
      enum: ["produto", "conteudo", "carreira", "estudo", "outro"],
      description: "Idea kind; defaults to 'outro'.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["title", "idempotency_key"],
} satisfies Tool["inputSchema"];

const createTaskInputSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Task title." },
    area_id: {
      type: "string",
      description:
        "UUID of one of the owner's areas. Use area_id or area_path, not both.",
    },
    area_path: {
      type: "string",
      description:
        "Area slug or full path in the owner's tree (e.g. 'trabalho/bees'). Use area_id or area_path, not both.",
    },
    energy: {
      type: "string",
      enum: [...ENERGIES],
      description: "Energy required: alta, media (default) or baixa.",
    },
    priority: {
      type: "string",
      enum: [...PRIORITIES],
      description: "Priority p1, p2 or p3; any priority puts the task in foco.",
    },
    due_on: {
      type: "string",
      description: "Due calendar day YYYY-MM-DD (optional).",
    },
    note: {
      type: "string",
      description: "Optional free-form note stored with the task.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["title", "idempotency_key"],
} satisfies Tool["inputSchema"];

const updateTaskInputSchema = {
  type: "object",
  properties: {
    task_id: {
      type: "string",
      description: "UUID of the task to edit (see list_tasks).",
    },
    title: { type: "string", description: "New task title." },
    note: {
      type: ["string", "null"],
      description: "New free-form note; null clears it.",
    },
    area_id: {
      type: ["string", "null"],
      description:
        "UUID of one of the owner's areas; null clears the area. Use area_id or area_path, not both.",
    },
    area_path: {
      type: ["string", "null"],
      description:
        "Area slug or full path in the owner's tree (e.g. 'trabalho/bees'); null clears the area. Use area_id or area_path, not both.",
    },
    energy: {
      type: "string",
      enum: [...ENERGIES],
      description: "Energy required: alta, media or baixa.",
    },
    priority: {
      type: ["string", "null"],
      enum: [...PRIORITIES, null],
      description:
        "Priority p1, p2 or p3; null clears it. A priority on a pendente task moves it to foco, clearing it on a foco task moves it back to pendente.",
    },
    due_on: {
      type: ["string", "null"],
      description: "Due calendar day YYYY-MM-DD; null clears it.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["task_id", "idempotency_key"],
} satisfies Tool["inputSchema"];

const postponeTaskInputSchema = {
  type: "object",
  properties: {
    task_id: { type: "string", description: "UUID of the task to postpone." },
    due_on: {
      type: ["string", "null"],
      description:
        "New due calendar day YYYY-MM-DD; omit to keep the current due date, null clears it.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["task_id", "idempotency_key"],
} satisfies Tool["inputSchema"];

const triageInboxInputSchema = {
  type: "object",
  properties: {
    inbox_item_id: {
      type: "string",
      description: "UUID of the pending inbox item (see list_inbox).",
    },
    target: {
      type: "string",
      enum: ["task", "idea", "archive"],
      description:
        "'task' creates a task, 'idea' creates an incubating idea, 'archive' discards the item.",
    },
    area_id: {
      type: "string",
      description:
        "UUID of one of the owner's areas to override the item's area. Use area_id or area_path, not both.",
    },
    area_path: {
      type: "string",
      description:
        "Area slug or full path in the owner's tree (e.g. 'trabalho/ntt') to override the item's area. Use area_id or area_path, not both.",
    },
    priority: {
      type: "string",
      enum: [...PRIORITIES],
      description: "Priority p1, p2 or p3 for target=task.",
    },
    energy: {
      type: "string",
      enum: [...ENERGIES],
      description: "Energy required for target=task: alta, media or baixa.",
    },
    due_on: {
      type: "string",
      description: "Due calendar day YYYY-MM-DD for target=task (optional).",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["inbox_item_id", "target", "idempotency_key"],
} satisfies Tool["inputSchema"];

const logHabitInputSchema = {
  type: "object",
  properties: {
    habit_id: { type: "string", description: "UUID of the habit to check off." },
    habit_slug: {
      type: "string",
      description:
        "Slug of the habit name (e.g. 'ler-30-min'), resolved from the owner's habits. Use habit_id or habit_slug, not both.",
    },
    on_date: {
      type: "string",
      description: "Calendar day YYYY-MM-DD (defaults to today in America/Sao_Paulo).",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["idempotency_key"],
} satisfies Tool["inputSchema"];

const createHabitInputSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Habit name." },
    area_slug: {
      type: "string",
      description: "Optional area slug to link the habit to (owner's area).",
    },
    cadence: {
      type: "string",
      enum: [...HABIT_CADENCES],
      description: "daily (targets 7 days/week) or weekly (default 1 day/week).",
    },
    target_per_week: {
      type: "integer",
      minimum: 1,
      maximum: 7,
      description:
        "Days per week for a weekly habit (1–7, default 1). Ignored for daily.",
    },
    idempotency_key: idempotencyProperty,
    dry_run: dryRunProperty,
  },
  required: ["title", "idempotency_key"],
} satisfies Tool["inputSchema"];

function failure(code: string, message: string): WriteOutcome {
  return { ok: false, error: { code, message } };
}

function invalidInput(error: z.ZodError): WriteOutcome {
  const fieldErrors = z.flattenError(error).fieldErrors;
  return {
    ok: false,
    error: { code: "invalid_input", message: "Invalid tool arguments", fieldErrors },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function auditToolName(toolName: string): string {
  return `tools/call:${toolName}`;
}

/** Reads the stored tool response out of an `audit_log` row, if present. */
function storedResponse(entry: AuditEntry): Record<string, unknown> | null {
  if (!isRecord(entry.result)) return null;
  const response = entry.result.response;
  return isRecord(response) ? response : null;
}

function replay(entry: AuditEntry, toolName: string): WriteOutcome {
  if (entry.tool !== auditToolName(toolName)) {
    return failure(
      "idempotency_conflict",
      `idempotency_key was already used by ${entry.tool}`,
    );
  }
  const stored = storedResponse(entry);
  if (!stored) {
    return failure("idempotency_conflict", "idempotency_key has no stored response");
  }
  return { ...stored, ok: true, replayed: true } as WriteSuccess;
}

interface ToolCaller {
  token: McpToken;
  ownerId: string;
}

type IdempotentArgs = Record<string, unknown> & {
  idempotency_key: string;
  dry_run: boolean;
};

/** Parsed tool args without the write envelope, for canonical hashing. */
function domainArgs(args: IdempotentArgs): Record<string, unknown> {
  const { idempotency_key: _key, dry_run: _dryRun, ...domain } = args;
  return domain;
}

/** Fields of a task echoed by `create_task` / `update_task`. */
function taskShape(task: Task) {
  return {
    title: task.title,
    areaId: task.areaId,
    energy: task.energy,
    priority: task.priority,
    dueOn: task.dueOn,
    status: task.status,
    notes: task.notes,
  };
}

/** Names of the fields an `update_task` call actually changed. */
function changedTaskFields(before: Task, after: Task): string[] {
  const fields = [
    "title",
    "notes",
    "areaId",
    "energy",
    "priority",
    "status",
    "dueOn",
  ] as const;
  return fields.filter((field) => before[field] !== after[field]);
}

export function createWriteTools(deps: WriteToolDeps): McpToolDefinition[] {
  const { repos } = deps;
  const now = deps.now ?? (() => new Date());

  /**
   * The MCP endpoint runs on the service-role client where RLS does not apply,
   * so `areas.findBySlug` could match another owner's area. Resolve slug/path/id
   * from the owner's own tree instead; ambiguous bare slugs come back as an
   * error listing the matching paths.
   */
  async function resolveOwnerArea(
    ref: string,
    ownerId: string,
  ): Promise<{ ok: true; area: Area | null } | { ok: false; outcome: WriteOutcome }> {
    const areas = (await repos.areas.list(ownerId)).filter(
      (area) => area.ownerId === ownerId,
    );
    const resolved = resolveAreaRef(areas, ref);
    if (resolved.ok) return { ok: true, area: resolved.value };
    if (resolved.error.code === "ambiguous_area") {
      return {
        ok: false,
        outcome: failure(
          "invalid_input",
          `ambiguous_area: '${resolved.error.ref}' matches ${resolved.error.paths.join(", ")} — use the full path`,
        ),
      };
    }
    return { ok: false, outcome: failure("not_found", "area_not_found") };
  }

  /**
   * Resolves a habit by uuid or by name slug, always inside the owner's own
   * habits. The MCP endpoint bypasses RLS, so a foreign id reads as
   * `not_found` — never touches another owner's habit.
   */
  async function resolveOwnerHabit(
    input: { habit_id?: string | undefined; habit_slug?: string | undefined },
    ownerId: string,
  ): Promise<{ ok: true; habit: Habit } | { ok: false; outcome: WriteOutcome }> {
    if (input.habit_id !== undefined) {
      const habit = await repos.content.findHabit(input.habit_id);
      if (!habit || habit.ownerId !== ownerId) {
        return { ok: false, outcome: failure("not_found", "habit_not_found") };
      }
      return { ok: true, habit };
    }

    const slug = habitSlug(input.habit_slug ?? "");
    const matches = (await repos.content.listHabits({ ownerId })).filter(
      (habit) =>
        habit.ownerId === ownerId && slug.length > 0 && habitSlug(habit.name) === slug,
    );
    if (matches.length === 0) {
      return { ok: false, outcome: failure("not_found", "habit_not_found") };
    }
    const active = matches.filter((habit) => habit.active);
    const candidates = active.length > 0 ? active : matches;
    const [habit] = candidates;
    if (!habit) {
      return { ok: false, outcome: failure("not_found", "habit_not_found") };
    }
    if (candidates.length > 1) {
      return { ok: false, outcome: failure("invalid_input", "ambiguous_habit_slug") };
    }
    return { ok: true, habit };
  }

  /**
   * Runs `execute` at most once per (token, idempotency_key) for successful
   * calls. The stored response (with real ids) is replayed on retry; failed
   * validations never claim the key so the caller can fix input and retry.
   */
  async function idempotent(
    toolName: string,
    args: IdempotentArgs,
    ctx: ToolCaller,
    execute: () => Promise<WriteOutcome>,
  ): Promise<WriteOutcome> {
    if (args.dry_run) {
      return execute();
    }

    const key = args.idempotency_key;
    const requestHash = hashPayload(domainArgs(args));

    const conflict = () =>
      new IdempotencyConflictError(
        `409 Conflict: idempotency_key '${key}' já foi usada em ${toolName} com payload diferente`,
      );

    const existing = await repos.mcp.findAuditByIdempotencyKey(ctx.token.id, key);
    if (existing) {
      if (
        existing.tool === auditToolName(toolName) &&
        existing.requestHash !== null &&
        existing.requestHash !== requestHash
      ) {
        throw conflict();
      }
      return replay(existing, toolName);
    }

    const outcome = await execute();
    if (!outcome.ok) {
      return outcome;
    }

    const entry = {
      ownerId: ctx.ownerId,
      tokenId: ctx.token.id,
      tool: auditToolName(toolName),
      params: { method: "tools/call", name: toolName, dryRun: false },
      idempotencyKey: key,
      requestHash,
      dryRun: false,
      resultSummary: summarizeResult(outcome),
      result: { outcome: "ok", response: outcome },
    };
    try {
      await repos.mcp.recordAudit(entry);
    } catch (cause) {
      // A concurrent identical call may have claimed the key first.
      const winner = await repos.mcp.findAuditByIdempotencyKey(ctx.token.id, key);
      if (winner) {
        if (
          winner.tool === auditToolName(toolName) &&
          winner.requestHash !== null &&
          winner.requestHash !== requestHash
        ) {
          throw conflict();
        }
        return replay(winner, toolName);
      }
      throw cause;
    }
    return outcome;
  }

  async function capture(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CaptureToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { text, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.capture, parsed.data, ctx, async () => {
      const at = now();
      const draftResult = parseCapture(text, at);
      if (!draftResult.ok) {
        return failure("invalid_input", draftResult.error.code);
      }
      const draft = draftResult.value;
      const resolvedArea = draft.areaSlug
        ? await resolveOwnerArea(draft.areaSlug, ctx.ownerId)
        : ({ ok: true, area: null } as const);
      if (!resolvedArea.ok) return resolvedArea.outcome;
      const areaId = resolvedArea.area?.id ?? null;

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          inboxItemId: null,
          areaId,
          xp: 0,
          draft,
        };
      }

      const item = await repos.inbox.create({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        rawText: draft.rawText,
        areaId,
        status: "pending",
        triagedKind: null,
        triagedId: null,
        createdAt: at,
        triagedAt: null,
      });
      await repos.gamification.record(
        [xpEventFor({ kind: "capture" }, toCalendarDate(at), item.id)],
        ctx.ownerId,
      );

      return {
        ok: true,
        dryRun: false,
        replayed: false,
        inboxItemId: item.id,
        areaId,
        xp: FIXED_ACTION_XP.capture,
        draft,
      };
    });
  }

  async function completeTask(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CompleteTaskToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { task_id, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.completeTask, parsed.data, ctx, async () => {
      const at = now();
      const task = await repos.tasks.findById(task_id);
      // The MCP endpoint runs on the service-role client, so ownership is
      // checked here instead of relying on RLS.
      if (!task || task.ownerId !== ctx.ownerId) {
        return failure("not_found", "task_not_found");
      }

      const result = completeTaskDomain(task, at);
      if (!result.ok) {
        return failure("domain_error", result.error.code);
      }

      const baseXp = result.value.events.reduce((sum, event) => sum + event.points, 0);
      const comeback = task.postponedCount >= COMEBACK_POSTPONE_THRESHOLD;

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          taskId: task.id,
          status: result.value.task.status,
          xp: 0,
          wouldAwardXp: baseXp,
          wouldUnlockComeback: comeback,
        };
      }

      const saved = await repos.tasks.save(result.value.task);
      await repos.gamification.record(result.value.events, ctx.ownerId);

      let xp = baseXp;
      if (comeback) {
        xp += await awardAchievementIfNew(repos, ctx.ownerId, "comeback", at, saved.id);
      }

      return {
        ok: true,
        dryRun: false,
        replayed: false,
        taskId: saved.id,
        status: saved.status,
        xp,
      };
    });
  }

  async function createIdeaTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CreateIdeaToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { title, body, area_slug, kind, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.createIdea, parsed.data, ctx, async () => {
      const at = now();
      const resolvedArea = area_slug
        ? await resolveOwnerArea(area_slug, ctx.ownerId)
        : ({ ok: true, area: null } as const);
      if (!resolvedArea.ok) return resolvedArea.outcome;
      const areaId = resolvedArea.area?.id ?? null;

      const ideaResult = createIdea({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        title,
        body: body ?? null,
        areaId,
        kind,
        createdAt: at,
      });
      if (!ideaResult.ok) {
        return failure("domain_error", ideaResult.error.code);
      }

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          ideaId: null,
          title: ideaResult.value.title,
          areaId,
          kind: ideaResult.value.kind,
          status: ideaResult.value.status,
        };
      }

      const saved = await repos.ideas.create(ideaResult.value);
      return {
        ok: true,
        dryRun: false,
        replayed: false,
        ideaId: saved.id,
        title: saved.title,
        areaId: saved.areaId,
        kind: saved.kind,
        status: saved.status,
      };
    });
  }

  async function createTaskTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CreateTaskToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { title, area_id, area_path, energy, priority, due_on, note, dry_run } =
      parsed.data;

    return idempotent(TOOL_NAMES.createTask, parsed.data, ctx, async () => {
      const at = now();
      let areaId: string | null = null;
      const areaRef = area_path ?? area_id;
      if (areaRef !== undefined) {
        const resolved = await resolveOwnerArea(areaRef, ctx.ownerId);
        if (!resolved.ok) return resolved.outcome;
        areaId = resolved.area?.id ?? null;
      }

      const taskResult = createTaskDomain(
        {
          id: randomUUID(),
          ownerId: ctx.ownerId,
          title,
          notes: note ?? null,
          areaId,
          energy: energy ?? undefined,
          priority: priority ?? null,
          dueOn: due_on ?? null,
        },
        at,
      );
      if (!taskResult.ok) {
        return failure("domain_error", taskResult.error.code);
      }
      const task = taskResult.value;
      const shape = {
        title: task.title,
        areaId: task.areaId,
        energy: task.energy,
        priority: task.priority,
        dueOn: task.dueOn,
        status: task.status,
        notes: task.notes,
      };

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          taskId: null,
          ...shape,
        };
      }

      const saved = await repos.tasks.create(task);
      return {
        ok: true,
        dryRun: false,
        replayed: false,
        taskId: saved.id,
        ...shape,
      };
    });
  }

  async function updateTaskTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = UpdateTaskToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const {
      task_id,
      title,
      note,
      area_id,
      area_path,
      energy,
      priority,
      due_on,
      dry_run,
    } = parsed.data;

    return idempotent(TOOL_NAMES.updateTask, parsed.data, ctx, async () => {
      const at = now();
      const task = await repos.tasks.findById(task_id);
      // Service-role client bypasses RLS: ownership is enforced here.
      if (!task || task.ownerId !== ctx.ownerId) {
        return failure("not_found", "task_not_found");
      }

      // `undefined` keeps the area, `null` clears it, a ref resolves inside
      // the owner's own tree (ambiguous bare slugs error with the paths).
      let areaId: string | null | undefined;
      const areaRef = area_path !== undefined ? area_path : area_id;
      if (areaRef === null) {
        areaId = null;
      } else if (areaRef !== undefined) {
        const resolved = await resolveOwnerArea(areaRef, ctx.ownerId);
        if (!resolved.ok) return resolved.outcome;
        if (resolved.area === null) return failure("not_found", "area_not_found");
        areaId = resolved.area.id;
      }

      const patch: TaskPatch = {
        ...(title !== undefined ? { title } : {}),
        ...(note !== undefined ? { notes: note } : {}),
        ...(areaId !== undefined ? { areaId } : {}),
        ...(energy !== undefined ? { energy } : {}),
        ...(priority !== undefined ? { priority } : {}),
        ...(due_on !== undefined ? { dueOn: due_on } : {}),
      };
      const result = updateTaskDomain(task, patch, at);
      if (!result.ok) return failure("domain_error", result.error.code);

      const next = result.value;
      const changed = changedTaskFields(task, next);
      if (changed.length === 0) {
        return failure("domain_error", "no_changes");
      }
      const shape = { ...taskShape(next), changed };

      if (dry_run) {
        return { ok: true, dryRun: true, replayed: false, taskId: task.id, ...shape };
      }

      const saved = await repos.tasks.save(next);
      return { ok: true, dryRun: false, replayed: false, taskId: saved.id, ...shape };
    });
  }

  async function postponeTaskTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = PostponeTaskToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { task_id, due_on, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.postponeTask, parsed.data, ctx, async () => {
      const at = now();
      const task = await repos.tasks.findById(task_id);
      if (!task || task.ownerId !== ctx.ownerId) {
        return failure("not_found", "task_not_found");
      }

      // Same pure rule as the /tarefas `postponeTask` Server Action:
      // status -> adiada, postponedCount + 1, optional re-date.
      const result = postponeTaskDomain(task, at, due_on);
      if (!result.ok) return failure("domain_error", result.error.code);
      const next = result.value;

      const shape = {
        taskId: task.id,
        status: next.status,
        previousStatus: task.status,
        postponedCount: next.postponedCount,
        dueOn: next.dueOn,
        previousDueOn: task.dueOn,
      };

      if (dry_run) {
        return { ok: true, dryRun: true, replayed: false, ...shape };
      }

      const saved = await repos.tasks.save(next);
      return { ok: true, dryRun: false, replayed: false, ...shape, taskId: saved.id };
    });
  }

  async function triageInboxTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = TriageInboxToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const {
      inbox_item_id,
      target,
      area_id,
      area_path,
      priority,
      energy,
      due_on,
      dry_run,
    } = parsed.data;

    return idempotent(TOOL_NAMES.triageInbox, parsed.data, ctx, async () => {
      const at = now();
      let areaId: string | undefined;
      const areaRef = area_path ?? area_id;
      if (areaRef !== undefined) {
        const resolved = await resolveOwnerArea(areaRef, ctx.ownerId);
        if (!resolved.ok) return resolved.outcome;
        if (resolved.area === null) return failure("not_found", "area_not_found");
        areaId = resolved.area.id;
      }

      const outcome = await triageInboxItem(
        repos,
        {
          ownerId: ctx.ownerId,
          inboxItemId: inbox_item_id,
          target,
          ...(areaId !== undefined ? { areaId } : {}),
          ...(priority !== undefined ? { priority } : {}),
          ...(energy !== undefined ? { energy } : {}),
          ...(due_on !== undefined ? { dueOn: due_on } : {}),
        },
        at,
        { dryRun: dry_run },
      );
      if (!outcome.ok) {
        return failure(
          outcome.error.code === "not_found" ? "not_found" : "domain_error",
          outcome.error.detail,
        );
      }
      const { item, createdId, areaId: effectiveAreaId, title, xp } = outcome.value;
      return {
        ok: true,
        dryRun: dry_run,
        replayed: false,
        inboxItemId: item.id,
        target,
        createdId: dry_run ? null : createdId,
        title,
        areaId: effectiveAreaId,
        status: item.status,
        triagedKind: item.triagedKind,
        xp: dry_run ? 0 : xp,
      };
    });
  }

  async function logHabitTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = LogHabitToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { on_date, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.logHabit, parsed.data, ctx, async () => {
      const resolved = await resolveOwnerHabit(parsed.data, ctx.ownerId);
      if (!resolved.ok) return resolved.outcome;
      const habit = resolved.habit;

      const at = now();
      const onDate = on_date ?? toCalendarDate(at);
      const logs = await repos.content.listHabitLogs({
        habitId: habit.id,
        ownerId: ctx.ownerId,
      });
      // Same pure rule as the `logHabit` Server Action: 1×/day no-op on repeat,
      // cadence cap for weekly habits, one `habit_done` XP event per day.
      const result = logHabitDomain(habit, logs, onDate);
      if (!result.ok) return failure("domain_error", result.error.code);

      const xp = result.value.events.reduce((sum, event) => sum + event.points, 0);
      const base = {
        habitId: habit.id,
        habitName: habit.name,
        slug: habitSlug(habit.name),
        onDate,
        created: result.value.created,
        alreadyDone: !result.value.created,
      };

      if (dry_run) {
        return {
          ok: true,
          dryRun: true,
          replayed: false,
          ...base,
          xp: 0,
          wouldAwardXp: xp,
        };
      }

      if (result.value.created) {
        await repos.content.saveHabitLog({ ...result.value.log, ownerId: ctx.ownerId });
        await repos.gamification.record(result.value.events, ctx.ownerId);
      }

      return { ok: true, dryRun: false, replayed: false, ...base, xp };
    });
  }

  async function createHabitTool(args: Record<string, unknown>, ctx: ToolCaller) {
    const parsed = CreateHabitToolSchema.safeParse(args);
    if (!parsed.success) return invalidInput(parsed.error);
    const { title, area_slug, cadence, target_per_week, dry_run } = parsed.data;

    return idempotent(TOOL_NAMES.createHabit, parsed.data, ctx, async () => {
      let area: Area | null = null;
      if (area_slug) {
        const resolvedArea = await resolveOwnerArea(area_slug, ctx.ownerId);
        if (!resolvedArea.ok) return resolvedArea.outcome;
        area = resolvedArea.area;
        if (!area) return failure("not_found", "area_not_found");
      }
      const areaId = area?.id ?? "";

      const existing = (await repos.content.listHabits({ ownerId: ctx.ownerId })).filter(
        (habit) => habit.ownerId === ctx.ownerId,
      );
      const sort = existing.reduce((max, habit) => Math.max(max, habit.sort), -1) + 1;

      const habitResult = createHabitDomain({
        id: randomUUID(),
        ownerId: ctx.ownerId,
        name: title,
        areaId,
        cadence,
        ...(target_per_week === undefined ? {} : { targetPerWeek: target_per_week }),
        sort,
      });
      if (!habitResult.ok) return failure("domain_error", habitResult.error.code);
      const habit = habitResult.value;
      const shaped = {
        title: habit.name,
        slug: habitSlug(habit.name),
        areaId: habit.areaId === "" ? null : habit.areaId,
        cadence: habit.cadence,
        targetPerWeek: habit.targetPerWeek,
        active: habit.active,
        sort: habit.sort,
      };

      if (dry_run) {
        return { ok: true, dryRun: true, replayed: false, habitId: null, ...shaped };
      }

      const saved = await repos.content.createHabit(habit);
      return { ok: true, dryRun: false, replayed: false, habitId: saved.id, ...shaped };
    });
  }

  return [
    {
      name: TOOL_NAMES.capture,
      description:
        "Capture one line into the inbox. Parses #area (slug or path like #trabalho/bees), !energia and /hoje|/amanha|/semana. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: captureInputSchema,
      scope: "write",
      handler: (args, ctx) => capture(args, ctx),
    },
    {
      name: TOOL_NAMES.completeTask,
      description:
        "Mark a task as done, award task XP and unlock comeback when eligible. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: completeTaskInputSchema,
      scope: "write",
      handler: (args, ctx) => completeTask(args, ctx),
    },
    {
      name: TOOL_NAMES.createIdea,
      description:
        "Create an incubating idea, optionally linked to an area. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: createIdeaInputSchema,
      scope: "write",
      handler: (args, ctx) => createIdeaTool(args, ctx),
    },
    {
      name: TOOL_NAMES.createTask,
      description:
        "Create a task, optionally in one of the owner's areas (area_id uuid or area_path like 'trabalho/bees'). Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: createTaskInputSchema,
      scope: "write",
      handler: (args, ctx) => createTaskTool(args, ctx),
    },
    {
      name: TOOL_NAMES.updateTask,
      description:
        "Edit an open task: title, note (null clears), due_on (null clears), priority (null clears), energy, area_id or area_path (null clears). A priority on a pendente task moves it to foco; clearing it on a foco task moves it back to pendente. Completed tasks are frozen (domain_error: task_already_completed) and a call that changes nothing returns domain_error: no_changes. Reuses the same domain rule as create_task. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: updateTaskInputSchema,
      scope: "write",
      handler: (args, ctx) => updateTaskTool(args, ctx),
    },
    {
      name: TOOL_NAMES.postponeTask,
      description:
        "Postpone a task: status becomes adiada, postponedCount + 1 and an optional new due_on (omit keeps the current date, null clears it). Reuses the same domain rule as the /tarefas postpone action; no XP is awarded. A completed task returns domain_error: task_already_completed. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: postponeTaskInputSchema,
      scope: "write",
      handler: (args, ctx) => postponeTaskTool(args, ctx),
    },
    {
      name: TOOL_NAMES.triageInbox,
      description:
        "Triage a pending inbox item into a task, an incubating idea or archive. Accepts an optional area override (area_id or area_path), plus priority/energy/due_on for tasks; awards +2 XP. Already-triaged items return a domain error without side effects. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: triageInboxInputSchema,
      scope: "write",
      handler: (args, ctx) => triageInboxTool(args, ctx),
    },
    {
      name: TOOL_NAMES.logHabit,
      description:
        "Check off a habit for a calendar day (habit_id or habit_slug from list_habits), award its habit_done XP and keep weekly cadence. Repeating the same day is a no-op (created:false, no extra XP, no duplicate log). Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: logHabitInputSchema,
      scope: "write",
      handler: (args, ctx) => logHabitTool(args, ctx),
    },
    {
      name: TOOL_NAMES.createHabit,
      description:
        "Create a habit (daily or weekly cadence) optionally linked to one of the owner's areas. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: createHabitInputSchema,
      scope: "write",
      handler: (args, ctx) => createHabitTool(args, ctx),
    },
  ];
}
