"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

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
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        // The first section, in page order, inside the band near the top.
        const first = sections.find((section) => visible.has(section.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, [key]);

  return (
    <nav aria-label={t("settings.sections")} className="lg:sticky lg:top-24 lg:self-start">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:block lg:space-y-5 lg:overflow-visible lg:p-0">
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
