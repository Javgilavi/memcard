"use client";

import { type ReactNode, useState, ViewTransition } from "react";
import Link from "@/components/ui/link";

/**
 * A link to a game page whose card morphs into the page's cover — but only
 * the card that was clicked. Naming every card made all shared covers fly
 * between listing pages at once; naming just the clicked one on click keeps
 * the motion to the one thing the user chose.
 */
export function MorphLink({
  href,
  name,
  title,
  rel,
  children,
}: {
  href: string;
  name: string;
  title: string;
  rel?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState(false);
  return (
    <Link
      href={href}
      title={title}
      rel={rel}
      className="block rounded-sm"
      // A discrete update: it commits before the navigation's transition starts,
      // so the name is in place when the browser takes the "before" snapshot.
      onClick={(e) => {
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) setActive(true);
      }}
    >
      {active ? (
        <ViewTransition name={name} share="cover-morph" default="none">
          <div>{children}</div>
        </ViewTransition>
      ) : (
        children
      )}
    </Link>
  );
}
