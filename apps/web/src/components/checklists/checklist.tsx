"use client";

import type { GameSummary } from "@memcard/core";
import { useState } from "react";
import { keepTickedAction } from "@/app/checklists/actions";
import { t, tn } from "@/lib/i18n";
import { StoryButton } from "../profile/story-button";
import { PlayedTile } from "../start/played-tile";
import Link from "../ui/link";
import { buttonClass } from "../ui/primitives";
import { ProgressBar } from "../ui/progress-bar";
import { ShareButton } from "../ui/share-button";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";
import { type Dare, nameOf, useDare } from "./dare";
import { darePath } from "./path";
import { drawChecklist } from "./picture";
import { setTick, useTicks } from "./ticks";

/** The first rows on a phone and on a computer. */
const EAGER = 12;

/** Next to the reader's own number: how it stands against the one in the link. */
function versus(dare: Dare, count: number) {
  const name = nameOf(dare);
  if (count === dare.count) return t("checklists.level", { name });
  return count < dare.count
    ? t("checklists.behind", { count: dare.count - count, name })
    : t("checklists.ahead", { count: count - dare.count, name });
}

/**
 * Covers to tap, and how many of them someone has played. A visitor's ticks stay in their browser
 * until they sign up. A player starts with what's in their library already, and adds the rest.
 */
export function Checklist({
  page,
  noun,
  shelf,
  games,
  player,
}: {
  /** Its address. */
  page: string;
  /** What they are: "indie games". */
  noun: string;
  /** The name of the player's shelf they're on, if they're not one of our own lists. */
  shelf?: string;
  games: GameSummary[];
  /** None for a visitor. */
  player?: { handle: string; played: string[] };
}) {
  const kept = useTicks();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [saving, send] = useSend();
  const toast = useToast();
  const total = games.length;
  const dare = useDare(total, player?.handle);

  const known = new Set(player?.played);
  const ticked = player ? picked : kept;
  const played = (gameId: string) => known.has(gameId) || ticked.has(gameId);
  const count = games.filter((game) => played(game.id)).length;
  const fresh = player ? [...picked].filter((gameId) => !known.has(gameId)) : [];

  function tick(gameId: string, on: boolean) {
    if (!player) return setTick(gameId, on);
    setPicked((before) => {
      const after = new Set(before);
      if (on) after.add(gameId);
      else after.delete(gameId);
      return after;
    });
  }

  const add = () =>
    send(async () => {
      const state = await keepTickedAction(fresh);
      if (state.ok) toast(tn("checklists.added", state.added));
      return state;
    });

  const path = darePath(page, count, player?.handle);
  // Whoever joins comes back to what they were dared to beat.
  const stillDared = dare ? darePath(page, dare.count, dare.from) : page;
  const text =
    count > 0
      ? shelf
        ? t("checklists.shelfShareText", { count, total, shelf })
        : t("checklists.shareText", { count, total, noun })
      : shelf
        ? t("checklists.shelfSharePlain", { total, shelf })
        : t("checklists.sharePlain", { total, noun });

  return (
    <div className="space-y-8">
      {dare ? (
        <p className="border-l-4 border-signal bg-surface px-4 py-3 font-semibold break-words">
          {t("checklists.dared", { name: nameOf(dare), count: dare.count })}{" "}
          {dare.from ? (
            <Link href={`/u/${dare.from}`} className="text-signal-text underline">
              {t("checklists.seeCard", { name: nameOf(dare) })}
            </Link>
          ) : null}
        </p>
      ) : null}

      <div>
        <ul
          aria-label={t("checklists.games")}
          className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 sm:gap-3 md:grid-cols-8 lg:grid-cols-10"
        >
          {games.map((game, place) => (
            <li key={game.id}>
              <PlayedTile
                game={game}
                size="tile"
                played={ticked.has(game.id)}
                known={known.has(game.id)}
                onChange={(on) => tick(game.id, on)}
                eager={place < EAGER}
              />
            </li>
          ))}
        </ul>

        {/* Always in sight while they tick: their number, and what to do with it. */}
        <div className="sticky bottom-20 z-10 mt-6 flex justify-center sm:bottom-6">
          <div className="notch flex w-full max-w-lg items-center gap-4 border border-line bg-surface px-4 py-3 shadow-lg">
            <div className="min-w-0 flex-1">
              <p
                role="status"
                className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"
              >
                <span>
                  <span className="font-mono text-xl font-semibold">{count}</span>{" "}
                  {t("checklists.of", { total })}
                </span>
                {dare && count > 0 ? (
                  <span className="min-w-0 text-xs break-words text-ink-muted">
                    {versus(dare, count)}
                  </span>
                ) : null}
              </p>
              <ProgressBar done={count} total={total} className="mt-1.5" />
            </div>
            {fresh.length > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={add}
                className={buttonClass("primary", "shrink-0 px-3 py-1.5")}
              >
                {t("checklists.add", { count: fresh.length })}
              </button>
            ) : (
              <ShareButton path={path} text={text} />
            )}
          </div>
        </div>
      </div>

      <section
        aria-labelledby="checklist-result"
        className="notch border border-line bg-surface px-6 py-6 sm:px-8"
      >
        <h2 id="checklist-result" className="text-2xl font-bold text-balance">
          {count === 0
            ? t("checklists.resultNone")
            : count === total
              ? t("checklists.resultAll", { total })
              : t("checklists.result", { count, total, noun })}
        </h2>
        {count > 0 ? (
          <>
            <p className="mt-2 text-ink-muted">{t("checklists.resultBody")}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <ShareButton path={path} text={text} label={t("checklists.dare")} />
              <StoryButton
                src={() => drawChecklist({ games, played, noun, shelf })}
                fileName={`memcard-${shelf ? "shelf" : page.slice(page.lastIndexOf("/") + 1)}.png`}
                title={t("checklists.picture")}
                alt={t("checklists.pictureAlt", { count, total, noun })}
              />
            </div>
          </>
        ) : null}
        {player ? null : (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
            <p className="max-w-prose font-semibold">
              {count > 0 ? t("checklists.keep") : t("checklists.keepNone")}
            </p>
            <Link
              href={`/sign-up?next=${encodeURIComponent(stillDared)}`}
              className={buttonClass("primary")}
            >
              {t("home.pitchCta")}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
