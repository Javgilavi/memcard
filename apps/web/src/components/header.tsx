import Link from "next/link";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { Logo } from "./logo";
import { SearchBox } from "./search-box";
import { SignOutButton } from "./sign-out-button";
import { buttonClass } from "./ui";

export async function Header() {
  const viewer = await getViewer();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <Link href="/" aria-label={t("brand.name")} className="shrink-0">
          <Logo />
        </Link>
        <SearchBox className="order-last w-full sm:order-none sm:w-auto sm:flex-1" />
        <nav className="ml-auto flex items-center gap-4 text-sm font-semibold sm:ml-0">
          {viewer ? (
            <>
              <Link href={`/u/${viewer.handle}/diary`} className="hover:text-signal-text">
                {t("nav.diary")}
              </Link>
              <Link href={`/u/${viewer.handle}/queue`} className="hover:text-signal-text">
                {t("nav.queue")}
              </Link>
              <Link href={`/u/${viewer.handle}`} className="hover:text-signal-text">
                {t("nav.profile")}
              </Link>
              <Link href="/settings" className="hidden hover:text-signal-text sm:inline">
                {t("nav.settings")}
              </Link>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link href="/sign-in" className="hover:text-signal-text">
                {t("nav.signIn")}
              </Link>
              <Link href="/sign-up" className={buttonClass("primary", "px-3 py-1.5")}>
                {t("nav.signUp")}
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
