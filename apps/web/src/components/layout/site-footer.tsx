import Link from "@/components/ui/link";
import { latestChangelogId } from "@/content/updates";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { WhatsNewLink } from "../updates/whats-new-link";

const linkClass = "font-semibold text-ink-muted hover:text-signal-text";

export async function SiteFooter() {
  const viewer = await getViewer();
  return (
    // Bottom padding leaves room for the phone tab bar.
    <footer className="mx-auto max-w-6xl 2xl:max-w-7xl px-4 pb-28 lg:pb-10">
      <nav
        aria-label={t("updates.footer")}
        className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-sm"
      >
        <Link href="/install" className={`${linkClass} in-app:hidden`}>
          {t("install.title")}
        </Link>
        <WhatsNewLink
          latestId={latestChangelogId()}
          signedIn={Boolean(viewer)}
          className={linkClass}
          newLabel={t("updates.newHint")}
        >
          {t("updates.changelog")}
        </WhatsNewLink>
        <Link href="/roadmap" className={linkClass}>
          {t("updates.roadmap")}
        </Link>
        <Link href="/guidelines" className={linkClass}>
          {t("legal.footerGuidelines")}
        </Link>
        <Link href="/privacy" className={linkClass}>
          {t("legal.footerPrivacy")}
        </Link>
      </nav>
    </footer>
  );
}
