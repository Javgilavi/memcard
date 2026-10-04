"use client";

import Link from "next/link";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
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

const ICONS = {
  home: icon(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />),
  browse: icon(
    <>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="9" rx="1" />
      <rect x="3" y="15" width="7" height="6" rx="1" />
      <rect x="14" y="15" width="7" height="6" rx="1" />
    </>,
  ),
  daily: icon(
    <>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16M9 15h6M12 12v6" />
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

/** Bottom tab bar on phones: the four places you go most, within thumb reach. */
export function MobileNav({
  handle,
  dailyEnabled,
  communityEnabled,
}: {
  handle: string | null;
  dailyEnabled: boolean;
  communityEnabled: boolean;
}) {
  const items = [
    { href: "/", label: t("nav.home"), icon: ICONS.home, match: (p: string) => p === "/" },
    {
      href: "/games",
      label: t("nav.browse"),
      icon: ICONS.browse,
      match: (p: string) => p.startsWith("/games"),
    },
    ...(dailyEnabled
      ? [
          {
            href: "/daily",
            label: t("nav.daily"),
            icon: ICONS.daily,
            match: (p: string) => p.startsWith("/daily"),
          },
        ]
      : []),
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
    ...(handle
      ? [
          {
            href: `/u/${handle}/diary`,
            label: t("nav.diary"),
            icon: ICONS.diary,
            match: (p: string) => p.startsWith(`/u/${handle}/diary`),
          },
          {
            href: `/u/${handle}`,
            label: t("nav.profile"),
            icon: ICONS.profile,
            match: (p: string) =>
              p.startsWith(`/u/${handle}`) && !p.startsWith(`/u/${handle}/diary`),
          },
        ]
      : [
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
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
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
                item.href === active ? "text-signal-text" : "text-ink-muted"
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
