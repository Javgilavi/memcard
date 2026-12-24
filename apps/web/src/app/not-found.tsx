import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold">{t("errors.notFoundTitle")}</h1>
      <p className="mt-3 text-ink-muted">{t("errors.notFoundBody")}</p>
      <Link href="/" className={buttonClass("secondary", "mt-6")}>
        {t("errors.home")}
      </Link>
    </div>
  );
}
