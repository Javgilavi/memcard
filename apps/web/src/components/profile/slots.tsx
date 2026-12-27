import type { listLovedBy, Profile } from "@memcard/core";
import { fillSlotsAction } from "@/app/u/[handle]/actions";
import { t } from "@/lib/i18n";
import { type CardGame, GameCard, MiniCard } from "../game/game-card";
import { EmptyState } from "../ui/empty-state";
import Link from "../ui/link";
import { buttonClass, SectionTitle } from "../ui/primitives";
import { FillSlots } from "./fill-slots";

/** Fewer than these aren't worth a suggestion: one game says little about anyone. */
const ENOUGH = 2;

function Row({ games }: { games: (CardGame | undefined)[] }) {
  return (
    <ol className="appear grid grid-cols-2 gap-4 sm:grid-cols-4">
      {games.map((game, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
        <li key={i}>
          {game ? (
            <GameCard game={game} size="fill" eager />
          ) : (
            <div className="notch aspect-[3/4] border-2 border-dashed border-line" />
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * The four games at the top of a profile. Until a player picks them, they're offered the ones they
 * rated best, and visitors see those instead of an empty space (nothing at all without any).
 */
export function Slots({
  slots,
  loved,
  isMe,
}: {
  slots: Profile["slots"];
  /** Only looked up when there are no slots. */
  loved: Awaited<ReturnType<typeof listLovedBy>>;
  isMe: boolean;
}) {
  const best = loved.map(({ game }) => game);
  if (slots.length === 0 && !isMe) {
    if (best.length === 0) return null;
    return (
      <section>
        <SectionTitle>{t("profile.slotsLoved")}</SectionTitle>
        <Row games={best} />
      </section>
    );
  }
  return (
    <section>
      <SectionTitle
        action={
          isMe ? (
            <Link
              href="/settings#slots"
              className="text-sm font-semibold text-signal-text hover:underline"
            >
              {t("profile.editSlots")}
            </Link>
          ) : null
        }
      >
        {t("profile.slots")}
      </SectionTitle>
      {slots.length > 0 ? (
        <Row games={[1, 2, 3, 4].map((n) => slots.find(({ position }) => position === n))} />
      ) : best.length >= ENOUGH ? (
        <div className="notch flex flex-wrap items-center gap-x-5 gap-y-4 border-2 border-dashed border-line p-4 sm:p-5">
          <div className="flex gap-2">
            {best.map((game) => (
              <MiniCard key={game.id} game={game} className="w-14" />
            ))}
          </div>
          <div className="min-w-52 flex-1">
            <p className="font-semibold">{t("profile.slotsSuggest")}</p>
            <p className="mt-1 text-sm text-ink-muted">
              {t("profile.slotsSuggestBody", { games: best.map(({ title }) => title).join(", ") })}
            </p>
          </div>
          <FillSlots
            act={fillSlotsAction.bind(
              null,
              best.map(({ id }) => id),
            )}
          />
        </div>
      ) : (
        <EmptyState title={t("profile.slotsEmpty")} body={t("profile.slotsEmptyMine")} />
      )}
    </section>
  );
}
