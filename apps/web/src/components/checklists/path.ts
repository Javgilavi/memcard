/** Where a checklist is. With a number, and whose it is, the link says what there is to beat. */
export const checklistPath = (id: string, count = 0, from?: string) =>
  `/checklists/${id}${count > 0 ? `#${from ? `${from}-` : ""}${count}` : ""}`;
