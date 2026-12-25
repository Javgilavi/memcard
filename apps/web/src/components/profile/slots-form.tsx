"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import { GameCard } from "../game/game-card";
import { SearchBox } from "../layout/search-box";
import { FieldError } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";

interface SlotGame {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  firstReleasedOn: string | null;
}

/**
 * Four slot pickers; each uses the instant search to choose a game. A line each on phones, covers
 * side by side on wide screens.
 */
export function SlotsForm({
  action,
  initial,
}: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  initial: (SlotGame | null)[];
}) {
  const [state, formAction] = useActionState(action, null);
  const [slots, setSlots] = useState<(SlotGame | null)[]>(initial);
  const setSlot = (index: number, game: SlotGame | null) =>
    setSlots((current) => current.map((g, i) => (i === index ? game : g)));

  return (
    <form action={formAction} className="space-y-4">
      <ol className="grid gap-3 sm:grid-cols-4 sm:gap-4">
        {slots.map((game, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
            key={i}
            className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3 sm:block sm:space-y-2"
          >
            <input type="hidden" name={`slot${i + 1}`} value={game?.id ?? ""} />
            {game ? (
              <GameCard game={game} size="tile" link={false} />
            ) : (
              <div className="notch-sm aspect-[3/4] border border-dashed border-ink-muted/60" />
            )}
            <div className="space-y-1">
              <span className="font-mono text-xs text-ink-muted">
                {t("settings.slot", { n: i + 1 })}
              </span>
              {game ? (
                <div className="flex items-baseline justify-between gap-3 sm:block">
                  <span className="block font-game leading-tight">{game.title}</span>
                  <button
                    type="button"
                    onClick={() => setSlot(i, null)}
                    aria-label={t("settings.removeNamed", { title: game.title })}
                    className="min-h-6 shrink-0 text-sm text-ink-muted underline hover:text-signal-text"
                  >
                    {t("settings.removeGame")}
                  </button>
                </div>
              ) : (
                <SearchBox onPick={(hit) => setSlot(i, hit)} />
              )}
            </div>
          </li>
        ))}
      </ol>
      <FieldError message={state && !state.ok ? state.message : undefined} />
      <div className="flex items-center gap-4">
        <SubmitButton>{t("settings.saveSlots")}</SubmitButton>
        {state?.ok ? (
          <span role="status" className="text-sm text-teal">
            {t("settings.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
