import { z } from "zod";
import { isCalendarDate, XP_EVENT_KINDS } from "./kernel";
import { ENERGIES, PRIORITIES, TASK_STATUSES } from "./tasks";

export const IdSchema = z.uuid();

export const CalendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
  .refine(isCalendarDate, "Invalid calendar date");

export const AreaSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/);
/** Bare slug or full slug path in the area tree (`trabalho/bees`). */
export const AreaPathSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_-]*)*$/);

export const EnergySchema = z.enum(ENERGIES);
export const PrioritySchema = z.enum(PRIORITIES);
export const TaskStatusSchema = z.enum(TASK_STATUSES);

export const XpEventSchema = z.object({
  kind: z.enum(XP_EVENT_KINDS),
  points: z.number().int().positive(),
  refId: IdSchema.nullable(),
  onDate: CalendarDateSchema,
});

export const TaskSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: z.string().trim().min(1),
  notes: z.string().nullable(),
  areaId: IdSchema.nullable(),
  energy: EnergySchema,
  status: TaskStatusSchema,
  priority: PrioritySchema.nullable(),
  dueOn: CalendarDateSchema.nullable(),
  postponedCount: z.number().int().nonnegative(),
  completedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const CaptureInputSchema = z.string().trim().min(1);

export const CaptureDraftSchema = z.object({
  rawText: z.string().min(1),
  text: z.string(),
  areaSlug: AreaPathSchema.nullable(),
  energy: EnergySchema.nullable(),
  dueOn: CalendarDateSchema.nullable(),
});
