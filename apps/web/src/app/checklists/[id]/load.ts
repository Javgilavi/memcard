import "server-only";
import { isChecklistId, listChecklists } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";

/** The checklist an address asks for, or null if there's no such list. */
export const loadChecklist = cache(async (id: string) => {
  if (!isChecklistId(id)) return null;
  const [checklist] = await listChecklists(getDb(), [id]);
  return checklist ?? null;
});
