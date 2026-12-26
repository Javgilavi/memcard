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
  /** Where the puzzle is, if it was an earlier day's. */
  earlier?: string;
}

/** A handle, the tries (x: out of them) and the day: `/daily#ana-2-2026-12-26`. */
const HASH = /^#(?:([a-z0-9_]{3,20})-)?([1-6x])-(\d{4}-\d\d-\d\d)$/;

/** Today's puzzle is always at the same address; an earlier one is at its own. */
export function challengePath(day: string, tries: number | "x", past: boolean, from?: string) {
  return `/daily${past ? `/${day}` : ""}#${from ? `${from}-` : ""}${tries}-${day}`;
}

function onHashChange(look: () => void) {
  window.addEventListener("hashchange", look);
  return () => window.removeEventListener("hashchange", look);
}

/**
 * The challenge in the page's address, unless it's the player's own. It's after the #, which
 * browsers keep to themselves: whoever opens it, the page is the same shared copy.
 */
export function useChallenge(day: string, me?: string, past = false): Challenge | null {
  const hash = useSyncExternalStore(
    onHashChange,
    () => window.location.hash,
    () => "",
  );
  const [found, from, tries, itsDay] = HASH.exec(hash) ?? [];
  if (!found || !itsDay || (from && from === me)) return null;
  // Only today's page is sent challenges of other days, and those to come aren't any.
  if (past ? itsDay !== day : itsDay > day) return null;
  return {
    from,
    tries: tries === "x" ? undefined : Number(tries),
    earlier: itsDay === day ? undefined : `/daily/${itsDay}${found}`,
  };
}

const nameOf = ({ from }: Challenge) => (from ? `@${from}` : t("daily.challenge.friend"));

/** Before the end: what there is to beat. */
export function ChallengeStrip({ challenge }: { challenge: Challenge }) {
  const { tries, earlier } = challenge;
  const name = nameOf(challenge);
  if (earlier) {
    return (
      <p className="daily-dare">
        {t("daily.challenge.earlier", { name })}{" "}
        <Link href={earlier} className="text-signal-text underline">
          {t("daily.challenge.playIt")}
        </Link>
      </p>
    );
  }
  return (
    <p className="daily-dare">
      {tries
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
  const { from, earlier } = challenge;
  // Another puzzle's: there's still that one to play.
  if (earlier) {
    return (
      <div className="mt-3">
        <ChallengeStrip challenge={challenge} />
      </div>
    );
  }
  return (
    <div className="daily-dare mt-3">
      <p>{outcome(challenge, puzzle)}</p>
      {from ? (
        <Link href={`/u/${from}`} className="text-signal-text hover:underline">
          {t("daily.challenge.seeCard", { name: nameOf(challenge) })}
        </Link>
      ) : null}
    </div>
  );
}
