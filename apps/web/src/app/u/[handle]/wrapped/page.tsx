import { listWrappedYears } from "@memcard/core";
import { getDb } from "@memcard/db";
import { notFound, redirect } from "next/navigation";
import { loadProfile } from "../load";

/** /u/<handle>/wrapped opens the latest year with saves (this year when there are none yet). */
export default async function WrappedIndex({ params }: { params: Promise<{ handle: string }> }) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const [latest] = await listWrappedYears(getDb(), profile.id);
  const thisYear = new Date().getUTCFullYear();
  redirect(
    `/u/${encodeURIComponent(profile.handle)}/wrapped/${Math.min(latest ?? thisYear, thisYear)}`,
  );
}
