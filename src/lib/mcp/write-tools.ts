/**
 * MCP write tools (scope `write`): `capture`, `complete_task`, `create_idea`,
 * `create_task`, `triage_inbox`.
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
import { createIdea } from "@/lib/domain/ideas";
import { toCalendarDate } from "@/lib/domain/kernel";
import type { AuditEntry, McpToken, Repositories } from "@/lib/domain/ports";
import { AreaSlugSchema, CalendarDateSchema } from "@/lib/domain/schemas";
import {
  completeTask as completeTaskDomain,
  createTask as createTaskDomain,
  ENERGIES,
  PRIORITIES,
} from "@/lib/domain/tasks";
import { awardAchievementIfNew } from "@/lib/server/achievements";
import { triageInboxItem } from "@/lib/server/inbox-triage";
import { summarizeResult } from "./audit";
import { hashPayload, IdempotencyConflictError } from "./idempotency";
import type { McpToolDefinition } from "./server";

export type WriteToolRepos = Pick<
  Repositories,
  "inbox" | "areas" | "tasks" | "ideas" | "gamification" | "mcp"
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
  triageInbox: "triage_inbox",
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
      name: TOOL_NAMES.triageInbox,
      description:
        "Triage a pending inbox item into a task, an incubating idea or archive. Accepts an optional area override (area_id or area_path), plus priority/energy/due_on for tasks; awards +2 XP. Already-triaged items return a domain error without side effects. Requires scope write and an idempotency_key; dry_run validates without persisting.",
      inputSchema: triageInboxInputSchema,
      scope: "write",
      handler: (args, ctx) => triageInboxTool(args, ctx),
    },
  ];
}
