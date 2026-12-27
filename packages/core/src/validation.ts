import { z } from "zod";
import { CoreError } from "./errors.ts";

export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;

/** Paths used by the app that must never be taken as handles. */
const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "about",
  "diary",
  "games",
  "help",
  "log",
  "memcard",
  "mcp",
  "me",
  "queue",
  "saves",
  "search",
  "settings",
  "sign_in",
  "sign_up",
  "staff",
  "support",
  "system",
]);

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(HANDLE_PATTERN, "3–20 characters: lowercase letters, numbers and underscores")
  .refine((h) => !RESERVED_HANDLES.has(h), "That handle is reserved");

/** Turns a name or email into a valid handle candidate. Uniqueness is checked separately. */
export function handleFromText(text: string): string {
  const base = text
    .split("@")[0]
    ?.normalize("NFKD")
    .replace(/[^\w]/g, "")
    .toLowerCase()
    .slice(0, 16);
  const padded = (base ?? "").padEnd(3, "0");
  return RESERVED_HANDLES.has(padded) ? `${padded}_1` : padded;
}

export const isoDate = z.iso.date();

export const statusSchema = z.enum([
  "playing",
  "finished",
  "paused",
  "dropped",
  "queued",
  "wishlist",
]);
export type LibraryStatus = z.infer<typeof statusSchema>;

/** Statuses that describe a playthrough and so can carry a save. */
export const saveStatusSchema = z.enum(["playing", "finished", "paused", "dropped"]);

export const ratingSchema = z.number().int().min(1).max(10);

export const reviewSchema = z.object({
  body: z.string().trim().min(1, "Write something or remove the review").max(20_000),
  hasSpoilers: z.boolean().default(false),
});

/** How many people a save can say it was played with. */
export const MAX_PLAYED_WITH = 10;
const playedWithSchema = z
  .array(z.string().max(100))
  .max(MAX_PLAYED_WITH, `Up to ${MAX_PLAYED_WITH} people`)
  .transform((ids) => [...new Set(ids)])
  .optional();

export const saveInputSchema = z
  .object({
    gameId: z.uuid(),
    status: saveStatusSchema.default("finished"),
    platformId: z.uuid().nullish(),
    startedOn: isoDate.nullish(),
    finishedOn: isoDate.nullish(),
    rating: ratingSchema.nullish(),
    isReplay: z.boolean().default(false),
    review: reviewSchema.nullish(),
    /** The ids of those they played it with (played-with.ts). */
    playedWith: playedWithSchema,
  })
  .refine((s) => !s.startedOn || !s.finishedOn || s.startedOn <= s.finishedOn, {
    message: "Finish date is before the start date",
    path: ["finishedOn"],
  })
  .refine((s) => !s.finishedOn || s.finishedOn <= latestAllowedDate(), {
    message: "Finish date is in the future",
    path: ["finishedOn"],
  });
export type SaveInput = z.input<typeof saveInputSchema>;

export const saveUpdateSchema = z.object({
  status: saveStatusSchema.optional(),
  platformId: z.uuid().nullish(),
  startedOn: isoDate.nullish(),
  finishedOn: isoDate.nullish(),
  rating: ratingSchema.nullish(),
  isReplay: z.boolean().optional(),
  /** `null` removes the review; `undefined` leaves it unchanged. */
  review: reviewSchema.nullish(),
  /** Everyone they played it with; `undefined` leaves them unchanged. */
  playedWith: playedWithSchema,
});
export type SaveUpdate = z.input<typeof saveUpdateSchema>;

export const sessionInputSchema = z.object({
  playedOn: isoDate.refine((d) => d <= latestAllowedDate(), "That date is in the future"),
  minutes: z.number().int().min(1).max(1440).nullish(),
  note: z.string().trim().max(2_000).default(""),
});
export type SessionInput = z.input<typeof sessionInputSchema>;

/** A session logged from the quick log, which finds (or starts) the save itself. */
export const playSessionInputSchema = sessionInputSchema.extend({ gameId: z.uuid() });
export type PlaySessionInput = z.input<typeof playSessionInputSchema>;

export const nameSchema = z.string().trim().min(1, "Enter a display name").max(50);

const NOT_AN_EMAIL = "Enter an email address";
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, NOT_AN_EMAIL)
  .pipe(z.email(NOT_AN_EMAIL));

export const profileInputSchema = z.object({
  name: nameSchema,
  handle: handleSchema,
  bio: z.string().trim().max(300).default(""),
});
export type ProfileInput = z.input<typeof profileInputSchema>;

/** Tomorrow in UTC, so users ahead of UTC can log today's date. */
export function latestAllowedDate(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}

/** Parses input with a schema, turning failures into a CoreError with per-field messages. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw new CoreError("invalid", Object.values(fields)[0] ?? "Invalid input", fields);
}
