import type { Memory } from "@memcard/core";
import { MiniCard } from "@/components/game/game-card";
import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { Strip, StripText } from "./strip";

/** A game finished on this day of another year, with the way back to what they wrote about it. */
export function MemoryStrip({ memory, today }: { memory: Memory; today: string }) {
  const { game, rating, saveId, yearsAgo } = memory;
  const title = tn("home.memory", yearsAgo);
  return (
    <Strip label={title} closing={{ strip: "memory", value: today, label: t("home.memoryClose") }}>
      <span aria-hidden="true" className="shrink-0">
        <MiniCard game={game} className="w-8" />
      </span>
      <StripText
        title={title}
        body={
          rating
            ? t("home.memoryRated", { title: game.title, blocks: rating / 2 })
            : t("home.memoryBody", { title: game.title })
        }
      />
      <Link href={`/saves/${saveId}`} className={buttonClass("secondary", "shrink-0 px-3 py-1.5")}>
        {t("home.memoryOpen")}
      </Link>
    </Strip>
  );
}
