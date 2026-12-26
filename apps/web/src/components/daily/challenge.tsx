"use client";

import type { DailyState } from "@memcard/core";
import { useSyncExternalStore } from "react";
import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";

/** What a shared link says: whose it is, unless they didn't sign it, and how they did. */
interface Challenge {
  from?: string;
  /** None: they didn't solve it. */
  tries?: number;
  /** The puzzle was another day's. */
  over: boolean;
}

/** A handle, the tries (x: out of them) and the day: `/daily#ana-2-2026-12-26`. */
const HASH = /^#(?:([a-z0-9_]{3,20})-)?([1-6x])-(\d{4}-\d\d-\d\d)$/;

export function challengePath(day: string, tries: number | "x", from?: string) {
  return `/daily#${from ? `${from}-` : ""}${tries}-${day}`;
}

function onHashChange(look: () => void) {
  window.addEventListener("hashchange", look);
  return () => window.removeEventListener("hashchange", look);
}

/**
 * The challenge in the page's address, unless it's the player's own. It's after the #, which
 * browsers keep to themselves: whoever opens it, the page is the same shared copy.
 */
export function useChallenge(day: string, me?: string): Challenge | null {
  const hash = useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );
  const [found, from, tries, itsDay] = HASH.exec(hash) ?? [];
  if (!found || (from && from === me)) return null;
  return { from, tries: tries === "x" ? undefined : Number(tries), over: itsDay !== day };
}

const nameOf = ({ from }: Challenge) => (from ? `@${from}` : t("daily.challenge.friend"));

/** Before the end: what there is to beat. */
export function ChallengeStrip({ challenge }: { challenge: Challenge }) {
  const { tries, over } = challenge;
  const name = nameOf(challenge);
  return (
    <p className="daily-dare">
      {over
        ? t("daily.challenge.over", { name })
        : tries
          ? tn("daily.challenge.solved", tries, { name })
          : t("daily.challenge.failed", { name })}
    </p>
  );
}

function outcome({ tries: theirs, ...challenge }: Challenge, puzzle: DailyState) {
  const name = nameOf(challenge);
  const mine = puzzle.guesses.length;
  if (!puzzle.solved) {
    return theirs
      ? tn("daily.challenge.onlyThem", theirs, { name })
      : t("daily.challenge.neither", { name });
  }
  if (!theirs) return t("daily.challenge.onlyYou", { name });
  if (theirs === mine) return t("daily.challenge.draw", { name });
  return theirs > mine
    ? tn("daily.challenge.won", theirs - mine, { name })
    : tn("daily.challenge.lost", mine - theirs, { name });
}

/** At the end: who did better, and the way to them. */
export function ChallengeOutcome({
  challenge,
  puzzle,
}: {
  challenge: Challenge;
  puzzle: DailyState;
}) {
  const { from, over } = challenge;
  return (
    <div className="daily-dare mt-3">
      {over ? null : <p>{outcome(challenge, puzzle)}</p>}
      {from ? (
        <Link href={`/u/${from}`} className="text-signal-text hover:underline">
          {t("daily.challenge.seeCard", { name: nameOf(challenge) })}
        </Link>
      ) : null}
    </div>
  );
}
