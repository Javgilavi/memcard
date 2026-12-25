"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { BROWSE_PATHS } from "./browse-paths";
import { useActiveTab } from "./use-active-tab";

const icon = (d: ReactNode) => (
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
    {d}
  </svg>
);

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  match: (pathname: string) => boolean;
  /** The Log button: a raised circle in the middle of the bar. */
  raised?: boolean;
}

const ICONS = {
  log: icon(<path d="M12 5v14M5 12h14" strokeWidth="2.4" />),
  home: icon(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />),
  browse: icon(
    <>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="9" rx="1" />
      <rect x="3" y="15" width="7" height="6" rx="1" />
      <rect x="14" y="15" width="7" height="6" rx="1" />
    </>,
  ),
  // A "?" block: a small puzzle a day, not a calendar.
  daily: icon(
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.24c-.7.35-1.1.9-1.1 1.6V14" />
      <path d="M12 17.2v.01" strokeWidth="2.4" />
      <path d="M6.5 6.5h.01M17.5 6.5h.01M6.5 17.5h.01M17.5 17.5h.01" strokeWidth="2.2" />
    </>,
  ),
  community: icon(
    <>
      <path d="M4 5h16v11H9l-5 4V5z" />
      <path d="M7.5 9h9M7.5 12h6" />
    </>,
  ),
  diary: icon(
    <>
      <path d="M6 3h11l3 3v15H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </>,
  ),
  profile: icon(
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>,
  ),
};

/**
 * Bottom tab bar on phones, within thumb reach: Home, Browse, a raised Log button
 * in the middle (a play session in two taps, /log), the daily puzzle, and You.
 * The community has its own button in the header; the diary is a tab on your profile.
 */
export function MobileNav({
  handle,
  dailyEnabled,
  communityEnabled,
}: {
  handle: string | null;
  dailyEnabled: boolean;
  communityEnabled: boolean;
}) {
  const daily = dailyEnabled
    ? [
        {
          href: "/daily",
          label: t("nav.daily"),
          icon: ICONS.daily,
          match: (p: string) => p.startsWith("/daily"),
        },
      ]
    : [];
  const items: NavItem[] = [
    { href: "/", label: t("nav.home"), icon: ICONS.home, match: (p: string) => p === "/" },
    {
      href: "/games",
      label: t("nav.browse"),
      icon: ICONS.browse,
      match: (p: string) => BROWSE_PATHS.some((part) => p.startsWith(part)),
    },
    ...(handle
      ? [
          {
            href: "/log",
            label: t("nav.log"),
            icon: ICONS.log,
            match: (p: string) => p.startsWith("/log"),
            raised: true,
          },
          ...daily,
          {
            href: `/u/${handle}`,
            label: t("nav.you"),
            icon: ICONS.profile,
            match: (p: string) => p.startsWith(`/u/${handle}`) || p.startsWith("/settings"),
          },
        ]
      : [
          ...daily,
          ...(communityEnabled
            ? [
                {
                  href: "/community",
                  label: t("nav.communityMobile"),
                  icon: ICONS.community,
                  match: (p: string) => p.startsWith("/community"),
                },
              ]
            : []),
          {
            href: "/sign-in",
            label: t("nav.signIn"),
            icon: ICONS.profile,
            match: (p: string) => p === "/sign-in",
          },
        ]),
  ];
  const { active, onNavigate } = useActiveTab(items);
  const index = items.findIndex((item) => item.href === active);
  // Same elastic bar as the header: lead edge first, trailing edge catches up.
  const lastIndex = useRef(index);
  const [direction, setDirection] = useState<"right" | "left" | "none">("none");
  useLayoutEffect(() => {
    const from = lastIndex.current;
    setDirection(
      from < 0 || index < 0 || from === index ? "none" : from < index ? "right" : "left",
    );
    lastIndex.current = index;
  }, [index]);
  const slot = 100 / items.length;
  const inset = slot * 0.32;

  return (
    <nav
      aria-label={t("nav.main")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      style={{ viewTransitionName: "mobile-nav" }}
    >
      {/* One bar that stretches to the tapped tab. */}
      <span
        aria-hidden="true"
        className={`tab-underline pointer-events-none absolute top-0 h-0.5 rounded-full bg-signal tab-underline-${direction}`}
        style={
          {
            "--tab-l": `${Math.max(index, 0) * slot + inset}%`,
            "--tab-r": `${(Math.max(index, 0) + 1) * slot - inset}%`,
            opacity: index < 0 ? 0 : 1,
          } as React.CSSProperties
        }
      />
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.href === active ? "page" : undefined}
              onClick={(event) => onNavigate(event, item.href)}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors duration-200 ${
                item.raised
                  ? "nav-log text-ink"
                  : item.href === active
                    ? "text-signal-text"
                    : "text-ink-muted"
              }`}
            >
              {/* Keyed on the active tab so the pop replays each time it's chosen. */}
              <span
                key={item.href === active ? "on" : "off"}
                className={item.href === active ? "tab-icon-pop" : undefined}
              >
                {item.icon}
              </span>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
