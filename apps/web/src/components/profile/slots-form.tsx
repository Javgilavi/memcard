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

/** Four slot pickers; each uses the instant search to choose a game. */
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
      <ol className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {slots.map((game, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
          <li key={i} className="space-y-2">
            <span className="font-mono text-xs text-ink-muted">
              {t("settings.slot", { n: i + 1 })}
            </span>
            <input type="hidden" name={`slot${i + 1}`} value={game?.id ?? ""} />
            {game ? (
              <>
                <GameCard game={game} size="fill" link={false} />
                <button
                  type="button"
                  onClick={() => setSlot(i, null)}
                  className="text-sm text-ink-muted underline hover:text-signal-text"
                >
                  {t("settings.removeGame")}
                </button>
              </>
            ) : (
              <>
                <div className="notch aspect-[3/4] border border-dashed border-line" />
                <SearchBox onPick={(hit) => setSlot(i, hit)} />
              </>
            )}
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
