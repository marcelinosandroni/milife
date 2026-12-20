import type { PersonaOutput } from "./provider";

/** Plain-text rendering of a persona answer, as stored in `reviews.ai_audit`. */
export const renderAuditText = (output: PersonaOutput): string => {
  const lines = [output.headline, "", output.diagnosis];
  if (output.evidence.length > 0) {
    lines.push("", output.evidence.map((item) => `- ${item}`).join("\n"));
  }
  lines.push("", output.action);
  if (output.roast) lines.push("", output.roast);
  return lines.join("\n");
};
