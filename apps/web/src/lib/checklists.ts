import "server-only";
import { CHECKLISTS, type ChecklistId } from "@memcard/core";
import { t } from "./i18n";

/** What a checklist is called, "100 games", and the question that is its title. */
export function wordsFor(id: ChecklistId) {
  const about = { total: CHECKLISTS[id].length, noun: t(`checklists.noun.${id}`) };
  return {
    ...about,
    name: t("checklists.name", about),
    title: t("checklists.title", about),
  };
}
