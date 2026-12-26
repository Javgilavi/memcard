"use client";

import type { DailyState } from "@memcard/core";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { formatDay } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import { ChallengeOutcome, ChallengeStrip, useChallenge } from "./challenge";
import { DailyKeyboard, LETTER_LABELS, letterStates } from "./daily-keyboard";
import { DailyShare } from "./daily-share";
import { NewPuzzleButton, NextPuzzle } from "./next-puzzle";

/** What came of a guess. `over`: the day has changed, and this puzzle with it. */
export type GuessOutcome =
  | { ok: true; solved: boolean; finished: boolean }
  | { ok: false; error: string; over: boolean };

/** What a puzzle from the past has that today's doesn't: another one to go on with, if any's left. */
export interface PastPuzzle {
  another: string | null;
}

type Suggestion = { id: string; title: string };
/** Top left, top right, middle, left, right and bottom. Which one opens when is up to the server. */
const coverParts = [
  "M17 37C24 11 55 8 72 20c16 11 14 28 6 43-11 21-35 24-53 13C9 65 9 51 17 37Z",
  "M166 19c22-13 49-7 57 13 8 18-4 39-21 47-19 8-42-4-45-22-3-15-2-29 9-38Z",
  "M84 111c18-20 46-24 65-11 20 13 19 39 3 57-18 20-50 19-65 3-14-15-17-32-3-49Z",
  "M4 171c12-25 38-31 57-19 19 11 24 37 9 55-15 19-44 21-60 5-13-13-14-25-6-41Z",
  "M165 219c23-20 52-14 64 5 13 21 1 50-19 57-24 8-52-9-54-29-1-13 1-25 9-33Z",
  "M53 277c14-19 42-25 60-11 19 15 18 45 2 63-17 18-46 22-62 7-16-16-17-39 0-59Z",
];
const wordPositions = [
  { id: "first", index: 0 },
  { id: "second", index: 1 },
  { id: "third", index: 2 },
  { id: "fourth", index: 3 },
  { id: "fifth", index: 4 },
];
const attemptSlots = ["attempt-1", "attempt-2", "attempt-3", "attempt-4", "attempt-5", "attempt-6"];
const MAX_GUESSES = attemptSlots.length;
const celebrationBits = [
  "spark-1",
  "spark-2",
  "spark-3",
  "spark-4",
  "spark-5",
  "spark-6",
  "spark-7",
  "spark-8",
];

/** A day's puzzle. `onGuess` takes a guess wherever it's kept, and has `puzzle` follow. */
export function DailyGame({
  puzzle,
  onGuess,
  streak,
  me,
  past,
}: {
  puzzle: DailyState;
  onGuess: (guess: string) => Promise<GuessOutcome>;
  /** The player's handle, if they have one. */
  me?: string;
  /** The player's days in a row. Undefined when they don't count, and points don't either. */
  streak?: number;
  /** It isn't today's. */
  past?: PastPuzzle;
}) {
  const [guess, setGuess] = useState("");
  const [error, setError] = useState({ message: "", over: false });
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [outcomeEffect, setOutcomeEffect] = useState<"win" | "loss" | null>(null);
  const [pending, startTransition] = useTransition();
  const challenge = useChallenge(puzzle.day, me, !!past);
  const gameAnswer =
    puzzle.kind === "cover" || (puzzle.kind === "clues" && puzzle.subject === "game");
  const activeAttempt = puzzle.finished ? MAX_GUESSES : puzzle.guesses.length + 1;
  const letters = useMemo(() => letterStates(puzzle.guesses), [puzzle.guesses]);
  const modeLabel =
    puzzle.kind === "wordle"
      ? t("daily.word")
      : puzzle.kind === "clues"
        ? t("daily.clues")
        : t("daily.cover");

  useEffect(() => {
    if (!gameAnswer || puzzle.finished || guess.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/v1/games/search?q=${encodeURIComponent(guess)}&limit=6`,
          {
            signal: controller.signal,
          },
        );
        const data = (await response.json()) as { games: Suggestion[] };
        setSuggestions(data.games.map((game) => ({ id: game.id, title: game.title })));
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      }
    }, 200);
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, [gameAnswer, guess, puzzle.finished]);

  function submit(value = guess) {
    if (!value.trim() || pending) return;
    setError({ message: "", over: false });
    startTransition(async () => {
      try {
        const result = await onGuess(value);
        if (!result.ok) {
          setError({ message: result.error, over: result.over });
          return;
        }
        if (result.finished) setOutcomeEffect(result.solved ? "win" : "loss");
        setGuess("");
        setSuggestions([]);
      } catch (cause) {
        unstable_rethrow(cause);
        // Most likely there's no connection: the guess stays where it was typed.
        setError({ message: t("daily.notSent"), over: false });
      }
    });
  }

  return (
    <section className="daily-machine" aria-label={t("daily.title")}>
      <div className="daily-machine-top" aria-hidden="true">
        <span className="daily-machine-light" />
        <span className="daily-machine-slits">
          <i />
          <i />
          <i />
        </span>
      </div>
      <div className="daily-machine-content">
        {challenge && !puzzle.finished ? <ChallengeStrip challenge={challenge} /> : null}
        <div className="daily-heading">
          <p className="daily-mode-label">{modeLabel}</p>
          <span className="daily-challenge-mark" aria-hidden="true">
            ✦
          </span>
        </div>
        <h2 className="daily-prompt">
          {puzzle.kind === "wordle"
            ? t("daily.wordPrompt")
            : puzzle.kind === "clues"
              ? puzzle.subject === "character"
                ? t("daily.characterPrompt")
                : t("daily.gamePrompt")
              : t("daily.coverPrompt")}
        </h2>
        <p className="daily-attempts">
          {t("daily.attempts", { used: puzzle.guesses.length, max: MAX_GUESSES })}
        </p>
        <div className="daily-progress" aria-hidden="true">
          {attemptSlots.map((slot, index) => (
            <span
              key={slot}
              className={
                "daily-progress-segment " +
                (index < puzzle.guesses.length
                  ? "is-used"
                  : index === puzzle.guesses.length && !puzzle.finished
                    ? "is-current"
                    : "")
              }
            />
          ))}
        </div>

        {puzzle.kind === "cover" && puzzle.coverSrc ? (
          <div className="daily-cover-stage">
            <div className="daily-cover-aura" aria-hidden="true" />
            <div className="daily-cover-frame">
              {/* biome-ignore lint/performance/noImgElement: made for this puzzle, already the right size */}
              <img
                src={puzzle.coverSrc}
                alt={t("daily.hiddenCover")}
                className="absolute inset-0 h-full w-full object-cover"
              />
              {!puzzle.finished ? (
                <svg
                  className="daily-cover-mask"
                  viewBox="0 0 240 360"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <mask id="daily-cover-reveal">
                      <rect width="240" height="360" fill="white" />
                      {puzzle.open.map((part) => (
                        <path key={part} d={coverParts[part]} fill="black" />
                      ))}
                    </mask>
                  </defs>
                  <rect
                    width="240"
                    height="360"
                    fill="var(--paper)"
                    mask="url(#daily-cover-reveal)"
                  />
                </svg>
              ) : null}
              <span className="daily-cover-corner" aria-hidden="true">
                ?
              </span>
            </div>
            <div className="daily-cover-caption" aria-hidden="true">
              <span className="daily-caption-line" />
              <span>
                0{puzzle.finished ? puzzle.guesses.length : activeAttempt} / 0{MAX_GUESSES}
              </span>
              <span className="daily-caption-line" />
            </div>
          </div>
        ) : null}

        {puzzle.kind === "clues" ? (
          <ol className="daily-clues">
            {puzzle.clues.map((clue, index) => (
              <li key={clue} className={index === puzzle.clues.length - 1 ? "is-latest" : ""}>
                <span className="daily-clue-number" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="daily-clue-text">{clue}</span>
                <span className="daily-clue-star" aria-hidden="true">
                  ✦
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        {puzzle.guesses.length ? (
          <section className="daily-history" aria-label={t("daily.previousGuesses")}>
            {puzzle.guesses.map((item, index) => (
              <div key={item.value} className={`daily-history-row is-${item.how}`}>
                <span className="daily-history-index">{String(index + 1).padStart(2, "0")}</span>
                {item.marks ? (
                  <div className="daily-word-tiles">
                    {item.marks.map((mark, at) => {
                      const letter = item.value[at] ?? "";
                      return (
                        <span
                          key={wordPositions[at]?.id}
                          className={`daily-word-tile is-${mark}`}
                          role="img"
                          aria-label={t(LETTER_LABELS[mark], { letter: letter.toUpperCase() })}
                        >
                          {letter}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <span className="daily-history-answer">{item.value}</span>
                    {item.how === "miss" ? null : (
                      <span className="daily-history-how">{t(`daily.how.${item.how}`)}</span>
                    )}
                  </>
                )}
              </div>
            ))}
          </section>
        ) : null}

        {puzzle.finished ? (
          <div
            className={`daily-result ${puzzle.solved ? "is-solved" : "is-failed"} ${outcomeEffect ? "is-animated" : ""}`}
            role="status"
          >
            {outcomeEffect === "win" ? (
              <div className="daily-result-burst" aria-hidden="true">
                {celebrationBits.map((bit) => (
                  <span key={bit} />
                ))}
              </div>
            ) : null}
            <span className="daily-result-badge" aria-hidden="true">
              {puzzle.solved ? t("daily.levelClear") : t("daily.gameOver")}
            </span>
            <span className="daily-result-icon" aria-hidden="true">
              {puzzle.solved ? "✦" : "×"}
            </span>
            <strong className="daily-result-title">
              {!puzzle.solved
                ? t("daily.failed")
                : streak === undefined
                  ? tn("daily.solvedIn", puzzle.guesses.length)
                  : t("daily.solved", { points: puzzle.points })}
            </strong>
            <p className="mt-1 text-sm">{t("daily.answer", { answer: puzzle.answer ?? "" })}</p>
            {streak && streak > 1 ? (
              <p className="text-sm font-semibold">{t("daily.streak", { count: streak })}</p>
            ) : null}
            {puzzle.game ? (
              <p className="text-sm">
                <Link
                  href={`/games/${puzzle.game.slug}`}
                  className="font-semibold text-signal-text hover:underline"
                >
                  {t("daily.seeGame", { title: puzzle.game.title })}
                </Link>
              </p>
            ) : null}
            {challenge ? <ChallengeOutcome challenge={challenge} puzzle={puzzle} /> : null}
            <DailyShare
              me={me}
              day={puzzle.day}
              mode={modeLabel}
              solved={puzzle.solved}
              guesses={puzzle.guesses}
              streak={streak}
              past={!!past}
            />
            {past ? (
              <Link
                href={past.another ? `/daily/${past.another}` : "/daily/past"}
                className={buttonClass("primary", "mt-3")}
              >
                {past.another
                  ? t("daily.past.another", { date: formatDay(new Date(past.another)) })
                  : t("daily.past.all")}
              </Link>
            ) : (
              <p className="mt-2 text-xs text-ink-muted">
                <NextPuzzle day={puzzle.day} />
              </p>
            )}
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            className="daily-form"
          >
            <label htmlFor="daily-guess" className="daily-input-label">
              <span className="daily-input-label-icon" aria-hidden="true">
                ✧
              </span>
              {t("daily.yourGuess")}
            </label>
            {puzzle.kind === "wordle" ? (
              <div className="daily-live-word" aria-hidden="true">
                {wordPositions.map((position) => (
                  <span key={position.id} className={guess[position.index] ? "is-filled" : ""}>
                    {guess[position.index]?.toUpperCase() ?? "·"}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="daily-input-wrap">
              <span className="daily-input-glyph" aria-hidden="true">
                ⌕
              </span>
              <input
                id="daily-guess"
                value={guess}
                onChange={(event) => setGuess(event.target.value)}
                maxLength={puzzle.kind === "wordle" ? 5 : 100}
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  puzzle.kind === "wordle" ? t("daily.wordPlaceholder") : t("daily.namePlaceholder")
                }
                className="daily-input"
              />
              <button type="submit" disabled={pending || !guess.trim()} className="daily-submit">
                {pending ? t("daily.checking") : t("daily.submit")}
                <span aria-hidden="true">↗</span>
              </button>
            </div>
            {gameAnswer && suggestions.length ? (
              <ul className="daily-suggestions" aria-label={t("daily.suggestions")}>
                {suggestions.map((game) => (
                  <li key={game.id}>
                    <button
                      type="button"
                      className="daily-suggestion"
                      onClick={() => {
                        setGuess(game.title);
                        setSuggestions([]);
                      }}
                    >
                      {game.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {error.message ? (
              <p className="mt-2 text-sm text-signal-text" role="alert">
                {error.message}{" "}
                {error.over ? (
                  <>
                    <NewPuzzleButton />{" "}
                    <Link href={`/daily/${puzzle.day}`} className="font-semibold underline">
                      {t("daily.past.finishThis")}
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
            {puzzle.kind === "wordle" ? (
              <DailyKeyboard
                states={letters}
                disabled={pending}
                onLetter={(letter) =>
                  setGuess((current) => (current.length < 5 ? current + letter : current))
                }
                onBackspace={() => setGuess((current) => current.slice(0, -1))}
                onEnter={() => submit()}
              />
            ) : null}
          </form>
        )}
      </div>
    </section>
  );
}
