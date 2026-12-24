import "server-only";
import { type CoreError, isCoreError } from "@memcard/core";
import { t } from "./i18n";

/** What a form action returns to its form. */
export type FormState = {
  ok: boolean;
  message?: string;
  fields?: Record<string, string>;
} | null;

/** With what was typed, for the form to keep after a failure (React empties it). */
export type DraftState = (NonNullable<FormState> & { draft?: string }) | null;

/** With the reason chosen too. */
export type ReportState = (NonNullable<DraftState> & { reason?: string }) | null;

/** What to tell the player about an expected failure: limits, verification and suspensions get our own wording. */
export function coreErrorMessage(error: CoreError) {
  if (error.code === "rate_limited") return t("errors.rateLimited");
  if (error.code === "unverified") return t("errors.unverified");
  if (error.code === "suspended") return t("errors.suspended");
  return error.message;
}

/**
 * Runs a mutation and turns expected failures (validation, permissions) into
 * form state. Unexpected errors are rethrown so they reach the error page.
 */
export async function toFormState(run: () => Promise<unknown>): Promise<FormState> {
  try {
    await run();
    return { ok: true };
  } catch (error) {
    if (isCoreError(error))
      return { ok: false, message: coreErrorMessage(error), fields: error.fields };
    console.error(error);
    return { ok: false, message: t("errors.generic") };
  }
}

/** Reads a report form and sends it. A failure gives back what the player chose and wrote. */
export async function toReportState(
  data: FormData,
  send: (report: { reason?: string; details: string }) => Promise<unknown>,
): Promise<ReportState> {
  const reason = formString(data, "reason");
  const details = formString(data, "details") ?? "";
  const state = await toFormState(() => send({ reason, details }));
  return state?.ok ? state : { ok: false, ...state, draft: details, reason };
}

export function formString(data: FormData, key: string): string | undefined {
  const value = data.get(key);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function formNumber(data: FormData, key: string): number | undefined {
  const value = formString(data, key);
  return value === undefined ? undefined : Number(value);
}

/** Reads the save form (create and edit share it). Empty fields mean "none". */
export function saveFieldsFromForm(data: FormData) {
  const body = formString(data, "review");
  return {
    status: formString(data, "status") as "finished" | "playing" | "paused" | "dropped" | undefined,
    platformId: formString(data, "platformId") ?? null,
    startedOn: formString(data, "startedOn") ?? null,
    finishedOn: formString(data, "finishedOn") ?? null,
    rating: formNumber(data, "rating") ?? null,
    isReplay: data.get("isReplay") === "on",
    review: body ? { body, hasSpoilers: data.get("hasSpoilers") === "on" } : null,
  };
}
