import { notFound, redirect } from "next/navigation";
import { goalPath, goalYearToSet } from "@/lib/goals";
import { requireViewer } from "@/lib/session";
import { loadGoals } from "../u/[handle]/goals/load";

/** /goals opens your own, for links that don't know who follows them: this year's, or one to set. */
export default async function MyGoals() {
  const viewer = await requireViewer("/goals");
  const found = await loadGoals(viewer.handle);
  if (!found) notFound();
  const thisYear = Number(found.today.slice(0, 4));
  const set = found.goals.some((goal) => goal.year === thisYear);
  redirect(goalPath(viewer.handle, set ? thisYear : goalYearToSet(found.today)));
}
