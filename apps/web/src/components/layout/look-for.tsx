"use client";

import { usePathname } from "next/navigation";
import { t } from "@/lib/i18n";
import Link from "../ui/link";
import { buttonClass } from "../ui/primitives";

/** What a link that leads nowhere was about, going by its address: "/games/hades-iii" is a game. */
function subject(path: string): { href: string; label: string } | null {
  const [section, name = "", rest] = path
    .split("/")
    .slice(1)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return "";
      }
    });
  if (section === "u" && name)
    return rest
      ? // Someone's shelf or year that's gone: they may still be here.
        { href: `/u/${encodeURIComponent(name)}`, label: t("errors.playerOf", { handle: name }) }
      : {
          href: `/people?${new URLSearchParams({ q: name })}`,
          label: t("errors.lookForPlayer", { name }),
        };
  if (section === "releases") return { href: "/releases", label: t("calendar.title") };
  if (section === "community") return { href: "/community", label: t("community.title") };
  const words = name.replace(/[-_]+/g, " ").trim().slice(0, 80);
  if (!["games", "series", "studios"].includes(section ?? "") || !/[\p{L}\p{N}]/u.test(words))
    return null;
  return {
    href: `/search?${new URLSearchParams({ q: words })}`,
    label: t("errors.lookFor", { words }),
  };
}

/** On the page for addresses that don't exist: a way to what the link was about. */
export function LookFor() {
  const about = subject(usePathname());
  if (!about) return null;
  return (
    <Link href={about.href} className={buttonClass("primary", "max-w-full wrap-anywhere")}>
      {about.label}
    </Link>
  );
}
