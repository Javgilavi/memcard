/** Where a checklist is. */
export const checklistPath = (id: string) => `/checklists/${id}`;

/**
 * The link to games to tick, with how many of them its sender has played, and who that is: it says
 * what there is to beat (dare.ts reads it).
 */
export const darePath = (page: string, count: number, from?: string) =>
  `${page}${count > 0 ? `#${from ? `${from}-` : ""}${count}` : ""}`;
