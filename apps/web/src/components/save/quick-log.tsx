"use client";

import type { GameToLog } from "@memcard/core";
import { useActionState, useEffect, useRef, useState } from "react";
import { type QuickLogState, quickLogAction } from "@/app/log/actions";
import Link from "@/components/ui/link";
import { formatMinutes } from "@/lib/format";
import { t } from "@/lib/i18n";
import { MiniCard } from "../game/game-card";
import { SearchBox, type SearchHit } from "../layout/search-box";
import { PlayIcon, StartTimer } from "../playing/start-timer";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";

type Pickable = Pick<
  GameToLog,
  "id" | "slug" | "title" | "coverUrl" | "firstReleasedOn" | "primaryGenre" | "goty"
> &
  Partial<Pick<GameToLog, "lastPlayedOn" | "minutes" | "sessions" | "tracked">>;

/** The player's own calendar day, which is what "today" means to them. */
const localDay = (offset = 0) =>
  new Date(Date.now() - offset * 86_400_000).toLocaleDateString("en-CA");

const DURATIONS = [30, 60, 120, 180];

function lastPlayed(game: Pickable) {
  if (!game.lastPlayedOn) return t("log.notYet");
  const days = Math.round((Date.parse(localDay()) - Date.parse(game.lastPlayedOn)) / 86_400_000);
  const when =
    days <= 0 ? t("log.today") : days === 1 ? t("log.yesterday") : t("log.daysAgo", { days });
  return game.minutes ? `${when} · ${formatMinutes(game.minutes)}` : when;
}

/**
 * Pick a game in progress (or search any game), say when and how long, save.
 * The session lands on the right playthrough (core logPlaySession); a burst of
 * pixels says it's saved.
 */
export function QuickLog({
  games,
  initial,
  handle,
  canStart,
}: {
  games: GameToLog[];
  /** A game to start with (from ?game=), in progress or not. */
  initial: Pickable | null;
  handle: string;
  /** Whether to offer the clock instead: none is running already. */
  canStart: boolean;
}) {
  const start = initial ? (games.find((g) => g.id === initial.id) ?? initial) : (games[0] ?? null);
  const [picked, setPicked] = useState<Pickable | null>(start);
  const [extra, setExtra] = useState<Pickable | null>(initial);
  const [day, setDay] = useState(localDay());
  const [minutes, setMinutes] = useState<number | null>(60);
  const [custom, setCustom] = useState(false);
  const [state, action] = useActionState<QuickLogState, FormData>(quickLogAction, null);
  const [burst, setBurst] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const errors = state?.fields ?? {};
  const list: Pickable[] =
    extra && !games.some((g) => g.id === extra.id) ? [extra, ...games] : games;

  useEffect(() => {
    if (!state?.ok) return;
    setBurst((n) => n + 1);
    toast(t("log.saved"));
    if (form.current) (form.current.elements.namedItem("note") as HTMLInputElement).value = "";
  }, [state, toast]);

  function pickSearched(hit: SearchHit) {
    const game = { ...hit, firstReleasedOn: hit.firstReleasedOn ?? null };
    setExtra(game);
    setPicked(game);
  }

  return (
    <div className="mt-6 space-y-6">
      <section aria-labelledby="log-pick">
        <h2 id="log-pick" className="font-mono text-xs tracking-widest text-ink-muted uppercase">
          {t("log.pick")}
        </h2>
        {list.length === 0 ? (
          <p className="mt-2 text-ink-muted">{t("log.none")}</p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {list.map((game) => {
              const on = picked?.id === game.id;
              return (
                <li key={game.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(game)}
                    className={`quick-log-game flex w-full items-center gap-3 border p-2 text-left transition ${
                      on
                        ? "border-signal bg-signal/10"
                        : "border-line bg-surface hover:border-ink-muted"
                    }`}
                  >
                    <MiniCard game={game} className="w-11" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{game.title}</span>
                      <span className="block truncate font-mono text-xs text-ink-muted">
                        {lastPlayed(game)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-3">
          <SearchBox onPick={pickSearched} label={t("log.searchLabel")} inputId="log-search" />
        </div>
      </section>

      {picked ? (
        <form
          ref={form}
          action={action}
          className="notch relative space-y-5 border border-line bg-surface p-4 sm:p-6"
        >
          <input type="hidden" name="gameId" value={picked.id} />
          <input type="hidden" name="playedOn" value={day} />
          <input type="hidden" name="hours" value={minutes ? String(minutes / 60) : ""} />
          <div>
            <p className="text-lg font-bold">
              {t("log.sessionOf")} <span className="font-game">{picked.title}</span>
            </p>
            {canStart && !picked.tracked ? (
              <StartTimer
                gameId={picked.id}
                className="mt-1 inline-flex min-h-6 items-center gap-1.5 text-sm font-semibold text-signal-text hover:underline"
              >
                <PlayIcon className="size-3" /> {t("playing.startInstead")}
              </StartTimer>
            ) : null}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("log.when")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {[0, 1].map((offset) => (
                <Chip
                  key={offset}
                  on={day === localDay(offset)}
                  onClick={() => setDay(localDay(offset))}
                >
                  {offset === 0 ? t("log.today") : t("log.yesterday")}
                </Chip>
              ))}
              <Input
                type="date"
                aria-label={t("log.otherDay")}
                value={day}
                max={localDay()}
                onChange={(e) => e.target.value && setDay(e.target.value)}
                className="w-auto"
              />
            </div>
            <FieldError message={errors.playedOn} />
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("log.howLong")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {DURATIONS.map((m) => (
                <Chip
                  key={m}
                  on={!custom && minutes === m}
                  onClick={() => {
                    setCustom(false);
                    setMinutes(m);
                  }}
                >
                  {formatMinutes(m)}
                </Chip>
              ))}
              <Chip on={custom} onClick={() => setCustom(true)}>
                {t("log.other")}
              </Chip>
              <Chip
                on={!custom && minutes === null}
                onClick={() => {
                  setCustom(false);
                  setMinutes(null);
                }}
              >
                {t("log.skipTime")}
              </Chip>
            </div>
            {custom ? (
              <div className="mt-3 max-w-40">
                <Label htmlFor="log-hours">{t("save.hours")}</Label>
                <Input
                  id="log-hours"
                  type="number"
                  min={0.25}
                  max={24}
                  step={0.25}
                  inputMode="decimal"
                  onChange={(e) =>
                    setMinutes(e.target.value ? Math.round(Number(e.target.value) * 60) : null)
                  }
                />
              </div>
            ) : null}
            <FieldError message={errors.minutes} />
          </fieldset>

          <div>
            <Label htmlFor="log-note">{t("save.note")}</Label>
            <Input
              id="log-note"
              name="note"
              maxLength={2000}
              placeholder={t("save.notePlaceholder")}
            />
            <FieldError message={errors.note} />
          </div>

          {state && !state.ok && state.message ? (
            <p role="alert" className="text-sm font-semibold text-signal-text">
              {state.message}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-4">
            <SubmitButton>{t("log.save")}</SubmitButton>
            {state?.ok && state.saveId ? (
              <Link
                href={`/saves/${state.saveId}`}
                className="text-sm font-semibold text-signal-text hover:underline"
              >
                {t("log.viewPlaythrough")} →
              </Link>
            ) : (
              <Link href={`/u/${handle}/diary`} className="text-sm text-ink-muted hover:text-ink">
                {t("log.diary")}
              </Link>
            )}
          </div>
          {burst > 0 ? <SaveBurst key={burst} /> : null}
        </form>
      ) : null}
    </div>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-10 rounded-full border px-3.5 text-sm font-semibold transition ${
        on
          ? "border-signal bg-signal text-on-signal"
          : "border-line bg-paper text-ink hover:border-ink-muted"
      }`}
    >
      {children}
    </button>
  );
}

/** A memory card that pops, with pixels flying off it: the session is saved. Decorative. */
export function SaveBurst() {
  return (
    <span
      aria-hidden="true"
      className="save-burst pointer-events-none absolute inset-0 grid place-items-center"
    >
      <span className="save-burst-card" />
      {Array.from({ length: 10 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed set of decorative pixels
        <span key={i} className="save-burst-pixel" style={{ "--i": i } as React.CSSProperties} />
      ))}
      <span className="save-burst-word font-game">{t("log.savedWord")}</span>
    </span>
  );
}
