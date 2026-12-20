import { z } from "zod";
import { CaptureInputSchema } from "@/lib/domain/schemas";

/** One-field capture: `{ text }` parsed by the domain one-line grammar. */
export const CaptureActionSchema = z.object({ text: CaptureInputSchema });
export type CaptureActionInput = z.infer<typeof CaptureActionSchema>;
