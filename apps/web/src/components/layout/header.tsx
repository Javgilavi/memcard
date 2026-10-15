import Link from "next/link";
import { Suspense } from "react";
import { communityAvailable } from "@/lib/community-availability";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { Avatar } from "../profile/avatar";
import { buttonClass } from "../ui/primitives";
import { HeaderTabs } from "./header-tabs";
import { InboxBell } from "./inbox-bell";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { NavigationProgress } from "./navigation-progress";
import { SearchBox } from "./search-box";
import { SignOutButton } from "./sign-out-button";

export async function Header() {
  const viewer = await getViewer();
  return (
    <>
      <header
        className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur-md"
        // Named so view transitions keep it still while page content moves.
        style={{ viewTransitionName: "site-header" }}
      >
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <div className="mx-auto flex max-w-5xl items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" aria-label={t("brand.name")} className="shrink-0">
            <Logo />
          </Link>
          <SearchBox className="min-w-0 flex-1" />
          {viewer && socialAvailable() ? (
            // Streams in after the header, so the count never holds up a page.
            <div className="shrink-0 sm:order-last">
              <Suspense fallback={<span className="block size-9" />}>
                <InboxBell viewerId={viewer.id} />
              </Suspense>
            </div>
          ) : null}
          <nav
            aria-label={t("nav.main")}
            className="hidden items-center gap-5 text-sm font-semibold sm:flex"
          >
            {viewer ? (
              <>
                <HeaderTabs
                  tabs={[
                    { href: "/games", label: t("nav.browse") },
                    ...(dailyAvailable() ? [{ href: "/daily", label: t("nav.daily") }] : []),
                    ...(communityAvailable()
                      ? [{ href: "/community", label: t("nav.community") }]
                      : []),
                    { href: `/u/${viewer.handle}/diary`, label: t("nav.diary") },
                    { href: `/u/${viewer.handle}/queue`, label: t("nav.queue") },
                    { href: "/settings", label: t("nav.settings") },
                  ]}
                />
                <SignOutButton />
                <Link
                  href={`/u/${viewer.handle}`}
                  aria-label={t("nav.profile")}
                  className="transition hover:-translate-y-0.5"
                >
                  <Avatar user={viewer} size={32} />
                </Link>
              </>
            ) : (
              <>
                <HeaderTabs
                  tabs={[
                    { href: "/games", label: t("nav.browse") },
                    ...(dailyAvailable() ? [{ href: "/daily", label: t("nav.daily") }] : []),
                    ...(communityAvailable()
                      ? [{ href: "/community", label: t("nav.community") }]
                      : []),
                    { href: "/sign-in", label: t("nav.signIn"), exact: true },
                  ]}
                />
                <Link href="/sign-up" className={buttonClass("primary", "px-3 py-1.5")}>
                  {t("nav.signUp")}
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <MobileNav
        handle={viewer?.handle ?? null}
        dailyEnabled={dailyAvailable()}
        communityEnabled={communityAvailable()}
      />
    </>
  );
}
