import "server-only";
import { getTasteMatches } from "@memcard/core";
import { getDb } from "@memcard/db";
import { getViewer } from "./session";

/** How well the viewer's taste matches each of these players', by id. Empty for visitors. */
export async function viewerMatches(people: { id: string }[]) {
  const viewer = await getViewer();
  const others = people.filter((person) => person.id !== viewer?.id);
  if (!viewer || others.length === 0) return undefined;
  return getTasteMatches(
    getDb(),
    viewer.id,
    others.map((person) => person.id),
  );
}
