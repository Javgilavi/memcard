import { LookFor } from "@/components/layout/look-for";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";

export const metadata = MISSING;

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold">{t("errors.notFoundTitle")}</h1>
      <p className="mt-3 text-ink-muted">{t("errors.notFoundBody")}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <LookFor />
        <Link href="/" className={buttonClass("secondary")}>
          {t("errors.home")}
        </Link>
      </div>
    </div>
  );
}
