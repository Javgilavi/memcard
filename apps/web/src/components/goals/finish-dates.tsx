import type { listUndatedFinishes } from "@memcard/core";
import { MiniCard } from "@/components/game/game-card";
import Link from "@/components/ui/link";
import { SectionTitle } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { FinishDateForm } from "./finish-date-form";

/** Games marked as finished during the year without a day: with one, they count for its goal. */
export function FinishDates({
  games,
  year,
  today,
}: {
  games: Awaited<ReturnType<typeof listUndatedFinishes>>;
  year: number;
  today: string;
}) {
  return (
    <section>
      <SectionTitle>{t("goals.undatedTitle")}</SectionTitle>
      <p className="mb-4 text-sm text-ink-muted">{t("goals.undatedBody", { year })}</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {games.map((game) => (
          <li
            key={game.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border border-line bg-surface p-3"
          >
            <MiniCard game={game} className="w-10" />
            <Link
              href={`/games/${game.slug}`}
              className="min-w-0 flex-[1_1_8rem] font-game text-[15px] hover:text-signal-text"
            >
              {game.title}
            </Link>
            <FinishDateForm game={game} today={today} />
          </li>
        ))}
      </ul>
    </section>
  );
}
