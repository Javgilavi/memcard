"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { showFocused } from "@/lib/show-focused";

export interface SettingsNavGroup {
  label: string;
  items: { id: string; label: string }[];
}

/**
 * Jumps between the settings sections. A row of chips on phones, a sticky
 * list beside the page on wide screens; the section in view is marked.
 */
export function SettingsNav({ groups }: { groups: SettingsNavGroup[] }) {
  const ids = groups.flatMap((group) => group.items.map((item) => item.id));
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join(" ");

  useEffect(() => {
    const sections = key
      .split(" ")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    let frame = 0;
    const update = () => {
      frame = 0;
      // The last section whose top has passed a line near the top of the screen…
      const line = window.innerHeight * 0.3;
      let current = sections[0]?.id ?? null;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) current = section.id;
      }
      // …except at the very bottom, where the last sections can't scroll up that far:
      // the one jumped to, if it's on screen, else the last.
      const root = document.documentElement;
      if (window.innerHeight + window.scrollY >= root.scrollHeight - 4) {
        const jumped = sections.find((section) => section.id === window.location.hash.slice(1));
        current =
          jumped && jumped.getBoundingClientRect().top < window.innerHeight
            ? jumped.id
            : (sections.at(-1)?.id ?? current);
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", update);
    };
  }, [key]);

  return (
    <nav aria-label={t("settings.sections")} className="lg:sticky lg:top-24 lg:self-start">
      <ul
        onFocus={showFocused}
        className="-mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:block lg:space-y-5 lg:overflow-visible lg:p-0"
      >
        {groups.map((group) => (
          <li key={group.label} className="contents lg:block">
            <p className="mb-1.5 hidden font-mono text-xs tracking-widest text-ink-muted uppercase lg:block">
              {group.label}
            </p>
            <ul className="contents lg:block lg:space-y-0.5">
              {group.items.map((item) => (
                <li key={item.id} className="shrink-0">
                  <a
                    href={`#${item.id}`}
                    aria-current={active === item.id ? "true" : undefined}
                    onClick={() => setActive(item.id)}
                    className="settings-nav-link"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
