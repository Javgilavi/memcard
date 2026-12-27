import { listPlayedMonths } from "@memcard/core";
import { getDb } from "@memcard/db";
import { notFound, redirect } from "next/navigation";
import { playedMonthPath } from "@/lib/months";
import { loadProfile } from "../load";

/** /u/<handle>/months opens the latest month with something in it, or this one. */
export default async function MonthsIndex({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const [latest] = await listPlayedMonths(getDb(), profile.id);
  redirect(playedMonthPath(profile.handle, latest ?? new Date().toISOString().slice(0, 7)));
}
