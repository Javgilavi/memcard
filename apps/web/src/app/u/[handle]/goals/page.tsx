import { notFound, redirect } from "next/navigation";
import { goalPath, goalYearToSet } from "@/lib/goals";
import { loadGoals } from "./load";

/** /u/<handle>/goals opens this year's goal, else the latest, else the one there's time to set. */
export default async function GoalsIndex({ params }: { params: Promise<{ handle: string }> }) {
  const found = await loadGoals((await params).handle);
  if (!found) notFound();
  const { profile, goals, today } = found;
  const thisYear = Number(today.slice(0, 4));
  const shown = goals.find((goal) => goal.year === thisYear) ?? goals[0];
  redirect(goalPath(profile.handle, shown?.year ?? goalYearToSet(today)));
}
