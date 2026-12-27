"use server";

import { answerStillPlaying, type StillPlayingAnswer } from "@memcard/core";
import { getDb } from "@memcard/db";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { toFormState } from "@/lib/actions";
import { earnBadges } from "@/lib/badges";
import { tellDiscordAfter } from "@/lib/discord";
import { HOME_STRIPS, type HomeStrip } from "@/lib/home-strips";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { clearReviewCopies } from "@/lib/visitor-copies";

/**
 * Hides one of Home's strips, for a click before the page's script has loaded. After that, the
 * browser writes the same cookie by itself (components/home/strip.tsx).
 */
export async function hideStripAction(strip: HomeStrip, value: string) {
  if (!Object.hasOwn(HOME_STRIPS, strip) || !/^\d{4}(-\d\d){0,2}$/.test(String(value))) return;
  const { cookie, seconds } = HOME_STRIPS[strip];
  (await cookies()).set(cookie, value, { path: "/", maxAge: seconds, sameSite: "lax" });
}

const stillPlayingSchema = z.object({
  gameId: z.uuid(),
  answer: z.enum(["playing", "finished", "paused", "dropped"] satisfies StillPlayingAnswer[]),
});

/** What became of a game that stands still. Home comes back with the answer, and asks about the next. */
export async function answerStillPlayingAction(gameId: string, answer: StillPlayingAnswer) {
  const viewer = await requireViewer("/");
  const said = stillPlayingSchema.safeParse({ gameId, answer });
  if (!said.success) return { ok: false, message: t("errors.generic") };
  const done: Partial<Awaited<ReturnType<typeof answerStillPlaying>>> = {};
  const state = await toFormState(async () => {
    Object.assign(done, await answerStillPlaying(getDb(), viewer.id, gameId, answer));
    if (done.save) clearReviewCopies({ gameId });
    if (done.news) tellDiscordAfter(viewer.id, done.news);
  });
  if (!state?.ok) return state;
  if (answer === "finished") await earnBadges(viewer.id);
  refresh();
  return { ok: true, finishedOn: done.finishedOn, save: done.save };
}
