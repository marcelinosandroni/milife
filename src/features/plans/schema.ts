import { z } from "zod";
import { IdSchema } from "@/lib/domain/schemas";

export const ToggleMilestoneActionSchema = z.object({ milestoneId: IdSchema });
