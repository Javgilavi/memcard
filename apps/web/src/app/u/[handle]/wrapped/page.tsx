import { listWrappedYears, wrappedYearToShow } from "@memcard/core";
import { getDb } from "@memcard/db";
import { notFound, redirect } from "next/navigation";
import { wrappedPath } from "@/lib/wrapped";
import { loadProfile } from "../load";

/**
 * /u/<handle>/wrapped opens the latest year with games in it, or in January the one that just
 * ended (this year when there are none yet).
 */
export default async function WrappedIndex({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const year = wrappedYearToShow(await listWrappedYears(getDb(), profile.id));
  redirect(wrappedPath(profile.handle, year ?? new Date().getUTCFullYear()));
}
