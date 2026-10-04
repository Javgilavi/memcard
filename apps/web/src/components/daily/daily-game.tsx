"use client";

import type { getDailyState } from "@memcard/core";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { submitDailyGuessAction } from "@/app/daily/actions";
import { t } from "@/lib/i18n";

type Puzzle = Awaited<ReturnType<typeof getDailyState>>;
type Suggestion = { id: string; title: string };
const revealOrder = [0, 15, 3, 12, 5, 10];
const coverCells = Array.from({ length: 16 }, (_, index) => ({ id: `cell-${index}`, index }));
const wordPositions = [
  { id: "first", index: 0 },
  { id: "second", index: 1 },
  { id: "third", index: 2 },
  { id: "fourth", index: 3 },
  { id: "fifth", index: 4 },
];

export function DailyGame({ puzzle }: { puzzle: Puzzle }) {
  const router = useRouter();
  const [guess, setGuess] = useState("");
  const [error, setError] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [pending, startTransition] = useTransition();
  const gameAnswer =
    puzzle.kind === "cover" || (puzzle.kind === "clues" && puzzle.subject === "game");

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
    setError("");
    startTransition(async () => {
      const result = await submitDailyGuessAction(puzzle.day, value);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setGuess("");
      setSuggestions([]);
      router.refresh();
    });
  }

  return (
    <section className="rounded-xl border border-line bg-surface p-5 sm:p-7">
      <p className="mb-2 font-mono text-xs uppercase tracking-wider text-signal-text">
        {puzzle.kind === "wordle"
          ? t("daily.word")
          : puzzle.kind === "clues"
            ? t("daily.clues")
            : t("daily.cover")}
      </p>
      <h2 className="mb-2 text-2xl font-bold">
        {puzzle.kind === "wordle"
          ? t("daily.wordPrompt")
          : puzzle.kind === "clues"
            ? puzzle.subject === "character"
              ? t("daily.characterPrompt")
              : t("daily.gamePrompt")
            : t("daily.coverPrompt")}
      </h2>
      <p className="mb-5 text-sm text-ink-muted">
        {t("daily.attempts", { used: puzzle.guesses.length, max: 6 })}
      </p>

      {puzzle.kind === "cover" && puzzle.coverSrc ? (
        <div className="relative mx-auto mb-6 aspect-[2/3] w-56 overflow-hidden border border-line bg-ink sm:w-64">
          <Image
            src={puzzle.coverSrc}
            alt={t("daily.hiddenCover")}
            fill
            sizes="(min-width: 640px) 256px, 224px"
            className="object-cover"
            unoptimized
          />
          {!puzzle.finished ? (
            <div className="absolute inset-0 grid grid-cols-4 grid-rows-4">
              {coverCells.map((cell) => (
                <span
                  key={cell.id}
                  className={
                    revealOrder.slice(0, puzzle.guesses.length + 1).includes(cell.index)
                      ? "bg-transparent"
                      : "border border-paper/20 bg-ink"
                  }
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {puzzle.kind === "clues" ? (
        <ol className="mb-6 list-inside list-decimal space-y-2 text-sm">
          {puzzle.clues.map((clue) => (
            <li key={clue}>{clue}</li>
          ))}
        </ol>
      ) : null}

      {puzzle.guesses.length ? (
        <section className="mb-6 space-y-2" aria-label={t("daily.previousGuesses")}>
          {puzzle.guesses.map((item, index) => (
            <div key={item.value} className="flex items-center gap-2">
              <span className="w-5 text-xs text-ink-muted">{index + 1}.</span>
              {item.marks ? (
                <div className="flex gap-1">
                  {wordPositions.map((position) => (
                    <span
                      key={position.id}
                      className={
                        "grid size-9 place-items-center rounded text-sm font-bold text-white " +
                        (item.marks?.[position.index] === "correct"
                          ? "bg-green-700"
                          : item.marks?.[position.index] === "present"
                            ? "bg-amber-600"
                            : "bg-gray-600")
                      }
                      role="img"
                      aria-label={`${item.value[position.index]}: ${item.marks?.[position.index]}`}
                    >
                      {item.value[position.index]}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-sm">{item.value}</span>
              )}
            </div>
          ))}
        </section>
      ) : null}

      {puzzle.finished ? (
        <div className="rounded-lg border border-line bg-paper p-4" role="status">
          <strong>
            {puzzle.solved ? t("daily.solved", { points: puzzle.points }) : t("daily.failed")}
          </strong>
          <p className="mt-1 text-sm">{t("daily.answer", { answer: puzzle.answer ?? "" })}</p>
          <p className="mt-2 text-xs text-ink-muted">{t("daily.comeBack")}</p>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="space-y-2"
        >
          <label htmlFor="daily-guess" className="block text-sm font-semibold">
            {t("daily.yourGuess")}
          </label>
          <div className="flex gap-2">
            <input
              id="daily-guess"
              value={guess}
              onChange={(event) => setGuess(event.target.value)}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              placeholder={
                puzzle.kind === "wordle" ? t("daily.wordPlaceholder") : t("daily.namePlaceholder")
              }
              className="min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 py-2 text-ink"
            />
            <button
              type="submit"
              disabled={pending || !guess.trim()}
              className="rounded-lg bg-signal px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {pending ? t("daily.checking") : t("daily.submit")}
            </button>
          </div>
          {gameAnswer && suggestions.length ? (
            <ul
              className="rounded-lg border border-line bg-paper"
              aria-label={t("daily.suggestions")}
            >
              {suggestions.map((game) => (
                <li key={game.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left text-sm hover:bg-surface"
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
          {error ? (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </section>
  );
}
