import { z } from "zod";
import { CoreError } from "./errors.ts";
import { parse } from "./validation.ts";

/** Why people report something, moderators hide it, or suspend an account. */
export const REPORT_REASONS = ["spam", "harassment", "spoiler", "illegal", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The most a reporter can add, and the most moderators can write about a decision. */
export const EXPLANATION_MAX = 1000;
const explanation = z
  .string()
  .trim()
  .max(EXPLANATION_MAX, `Keep it under ${EXPLANATION_MAX.toLocaleString("en")} characters`)
  .default("");
/** "It's illegal" alone doesn't say enough: the EU Digital Services Act asks for the why, both ways. */
const ENOUGH = 10;

const reportSchema = z
  .object({ reason: z.enum(REPORT_REASONS), details: explanation })
  .refine(({ reason, details }) => reason !== "illegal" || details.length >= ENOUGH, {
    path: ["details"],
    message: "Tell us why it's illegal",
  });

/** What a report says: the reason, and what the reporter adds. */
export const parseReport = (raw: unknown) => parse(reportSchema, raw);

/** What moderators tell the player they decide about, in their own words. */
export function parseNote(raw: unknown, reason: ReportReason): string {
  const { note } = parse(z.object({ note: explanation }), { note: raw });
  if (reason === "illegal" && note.length < ENOUGH) {
    const message = "Say which law it breaks and why: whoever wrote it is told";
    throw new CoreError("invalid", message, { note: message });
  }
  return note;
}
