import { Suspense } from "react";
import Link from "@/components/ui/link";
import { communityAvailable } from "@/lib/community-availability";
import { dailyAvailable } from "@/lib/daily-availability";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { PlayingStrip } from "../playing/playing-strip";
import { Avatar } from "../profile/avatar";
import { buttonClass } from "../ui/primitives";
import { BROWSE_PATHS } from "./browse-paths";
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
        className="site-header sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur-md"
        // Named so view transitions keep it still while page content moves.
        style={{ viewTransitionName: "site-header" }}
      >
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <div className="mx-auto flex max-w-6xl 2xl:max-w-7xl items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" aria-label={t("brand.name")} className="shrink-0">
            <Logo />
          </Link>
          <SearchBox className="min-w-0 flex-1" />
          <nav
            aria-label={t("nav.main")}
            className="hidden items-center gap-5 text-sm font-semibold lg:flex"
          >
            {viewer ? (
              <>
                <HeaderTabs
                  tabs={[
                    { href: "/games", label: t("nav.browse"), also: BROWSE_PATHS },
                    ...(dailyAvailable() ? [{ href: "/daily", label: t("nav.daily") }] : []),
                    ...(communityAvailable()
                      ? [{ href: "/community", label: t("nav.community") }]
                      : []),
                    { href: "/people", label: t("nav.people") },
                    { href: `/u/${viewer.handle}/diary`, label: t("nav.diary") },
                  ]}
                />
                <Link href="/log" className={buttonClass("primary", "px-3 py-1.5")}>
                  + {t("nav.log")}
                </Link>
                <SignOutButton />
                <Link
                  href={`/u/${viewer.handle}`}
                  aria-label={t("nav.profile")}
                  className="transition hover:-translate-y-0.5"
                >
                  <Avatar user={viewer} size={32} named />
                </Link>
              </>
            ) : (
              <>
                <HeaderTabs
                  tabs={[
                    { href: "/games", label: t("nav.browse"), also: BROWSE_PATHS },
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
          {viewer && communityAvailable() ? (
            // On phones the community lives up here, next to the inbox, not in the tab bar.
            <Link
              href="/community"
              aria-label={t("nav.community")}
              className="grid size-9 shrink-0 place-items-center text-ink-muted hover:text-ink lg:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 5h16v11H9l-5 4V5z" />
                <path d="M7.5 9h9M7.5 12h6" />
              </svg>
            </Link>
          ) : null}
          {viewer && socialAvailable() ? (
            // Streams in after the header, so the count never holds up a page.
            <div className="shrink-0">
              <Suspense fallback={<span className="block size-9" />}>
                <InboxBell viewerId={viewer.id} />
              </Suspense>
            </div>
          ) : null}
        </div>
        {viewer ? (
          <Suspense fallback={null}>
            <PlayingStrip />
          </Suspense>
        ) : null}
      </header>
      <MobileNav
        handle={viewer?.handle ?? null}
        dailyEnabled={dailyAvailable()}
        communityEnabled={communityAvailable()}
      />
    </>
  );
}
