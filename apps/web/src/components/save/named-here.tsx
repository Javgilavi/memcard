import {
  getStatus,
  listPlatformsForGame,
  listUserSavesForGame,
  listWhoCanBeNamed,
  type SaveDetail,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import { logSaveAction } from "@/app/games/[slug]/actions";
import { takeNameOffAction } from "@/app/saves/[id]/actions";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { reviewLock } from "@/lib/session";
import { buttonClass } from "../ui/primitives";
import { LogSaveDialog } from "./log-save-dialog";
import { TakeNameOff } from "./take-name-off";

/**
 * For someone whose save says they played it together: a way to have it in their own diary, filled
 * in with what the other one said, and one to take their name off.
 */
export async function NamedHere({ save, viewerId }: { save: SaveDetail; viewerId: string }) {
  const db = getDb();
  const { author, game } = save;
  const mine = (await listUserSavesForGame(db, viewerId, game.id)).at(-1);
  return (
    <section
      aria-label={t("save.playedWith.says", { name: author.name })}
      className="border-l-4 border-signal bg-surface/80 px-4 py-3"
    >
      <h2 className="text-lg font-bold break-words">
        {t("save.playedWith.says", { name: author.name })}
      </h2>
      <p className="text-sm text-ink-muted">
        {t(mine ? "save.playedWith.haveIt" : "save.playedWith.addBody")}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {mine ? (
          <Link href={`/saves/${mine.id}`} className={buttonClass("secondary")}>
            {t("save.playedWith.seeMine")}
          </Link>
        ) : (
          <AddToMine save={save} viewerId={viewerId} />
        )}
        <TakeNameOff
          name={author.name}
          takeOff={takeNameOffAction.bind(null, save.id)}
          label={t(mine ? "save.playedWith.takeOff" : "save.playedWith.notMe")}
        />
      </div>
    </section>
  );
}

async function AddToMine({ save, viewerId }: { save: SaveDetail; viewerId: string }) {
  const db = getDb();
  const { author, game } = save;
  const [platforms, status, canBeNamed, reviewLocked] = await Promise.all([
    listPlatformsForGame(db, game.id),
    getStatus(db, author.id, game.id),
    listWhoCanBeNamed(db, viewerId, game.id),
    reviewLock(),
  ]);
  const party = [author, ...save.playedWith].map(({ id }) => id);
  return (
    <LogSaveDialog
      gameId={game.id}
      gameTitle={game.title}
      platforms={platforms}
      action={logSaveAction.bind(null, game.id, game.slug)}
      initial={{
        status:
          !save.finishedOn && (status === "playing" || status === "paused" || status === "dropped")
            ? status
            : "finished",
        platformId: save.platformId,
        startedOn: save.startedOn,
        finishedOn: save.finishedOn,
      }}
      playedWith={{
        gameId: game.id,
        named: canBeNamed.filter(({ id }) => party.includes(id)),
      }}
      reviewLocked={reviewLocked}
      label={t("save.playedWith.addToMine")}
      className=""
    />
  );
}
