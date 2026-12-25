import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import Link from "../ui/link";

/** For visitors who followed a shared link: what they just saw, for the games they play. */
export function StartYours({ text }: { text: string }) {
  return (
    <aside className="notch flex flex-wrap items-center justify-between gap-4 border border-line bg-surface p-5">
      <p className="max-w-prose font-semibold">{text}</p>
      <Link href="/sign-up" className={buttonClass("primary")}>
        {t("home.pitchCta")}
      </Link>
    </aside>
  );
}
