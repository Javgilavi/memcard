import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

/** For a player who hasn't logged anything that can be played with others. */
export function AddYourGames() {
  return (
    <EmptyState
      title={t("together.newTitle")}
      body={t("together.newBody")}
      action={
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/settings#connections" className={buttonClass("primary")}>
            {t("together.newSteam")}
          </Link>
          <Link href="/games?tag=co-op" className={buttonClass("secondary")}>
            {t("home.heroBrowse")}
          </Link>
        </div>
      }
    />
  );
}
