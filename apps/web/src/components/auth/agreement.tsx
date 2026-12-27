import { t } from "@/lib/i18n";
import Link from "../ui/link";

/** What someone agrees to by making an account. */
export function Agreement() {
  return (
    <p className="text-xs text-ink-muted">
      {t("legal.agreeLead")}{" "}
      <Link href="/guidelines" className="underline hover:text-ink">
        {t("legal.agreeGuidelines")}
      </Link>{" "}
      {t("legal.agreeAnd")}{" "}
      <Link href="/privacy" className="underline hover:text-ink">
        {t("legal.agreePrivacy")}
      </Link>
      .
    </p>
  );
}
