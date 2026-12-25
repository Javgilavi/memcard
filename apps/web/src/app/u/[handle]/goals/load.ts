import { getPlayerToday, isGoalYear, listYearGoals } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../load";

/** A player and all their goals, with what day it is for them. Null in previews. */
export const loadGoals = cache(async (handle: string) => {
  const profile = socialAvailable() ? await loadProfile(handle) : null;
  if (!profile) return null;
  const [goals, today] = await Promise.all([
    listYearGoals(getDb(), profile.id),
    getPlayerToday(getDb(), profile.id),
  ]);
  return { profile, goals, today };
});

/** The same with the year in the address and its goal, if there's one. Null for a year without goals. */
export async function loadGoalYear(params: Promise<{ handle: string; year: string }>) {
  const { handle, year: raw } = await params;
  const year = Number(raw);
  const found = /^\d{4}$/.test(raw) ? await loadGoals(handle) : null;
  if (!found || !isGoalYear(year, found.today)) return null;
  return { ...found, year, goal: found.goals.find((goal) => goal.year === year) ?? null };
}
