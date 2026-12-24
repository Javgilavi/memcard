"use client";

import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { useHasUnseen } from "./seen-store";

/**
 * A link to /changelog with a small "New" dot for signed-in players who
 * haven't opened it since the latest entry. Visitors never see the dot.
 */
export function WhatsNewLink({
  latestId,
  signedIn,
  className,
  newLabel,
  children,
}: {
  latestId: string | null;
  signedIn: boolean;
  className?: string;
  /** Read by screen readers after the link text, e.g. "new since your last visit". */
  newLabel: string;
  children: ReactNode;
}) {
  const unseen = useHasUnseen(signedIn ? latestId : null);
  return (
    <Link href="/changelog" className={className}>
      {children}
      {unseen ? (
        <>
          <span
            aria-hidden="true"
            data-testid="whats-new-dot"
            className="ml-1.5 inline-block size-2 rounded-full bg-signal align-middle"
          />
          <span className="sr-only">{` (${newLabel})`}</span>
        </>
      ) : null}
    </Link>
  );
}
