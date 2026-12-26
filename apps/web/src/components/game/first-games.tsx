import Link from "@/components/ui/link";
import { t, tn } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/** Where a player with an empty diary starts: with the games they've played, or by rating them. */
export function FirstGames({ toRate }: { toRate: number }) {
  return toRate > 0 ? (
    <Link href="/rate" className={buttonClass("primary")}>
      {tn("rate.nudgeAction", toRate)}
    </Link>
  ) : (
    <Link href="/start" className={buttonClass("primary")}>
      {t("start.link")}
    </Link>
  );
}
