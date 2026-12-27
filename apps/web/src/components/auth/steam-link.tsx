"use client";

import { type ReactNode, useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";

/** Off to Steam's sign-in page (app/api/connect/steam/start), and back. */
export function SteamLink({
  signIn = false,
  next,
  assistant,
  look = "primary",
  className,
  children,
}: {
  /** To sign in with it, instead of connecting it to the account they're in. */
  signIn?: boolean;
  next?: string;
  assistant?: string;
  look?: "primary" | "secondary";
  className?: string;
  children: ReactNode;
}) {
  // Steam's page can take a moment on a phone: say something's happening. Coming back with the
  // browser's Back button restores the page as it was, so reset.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const asked = new URLSearchParams({
    ...(signIn && { for: "sign-in" }),
    ...(next && { next }),
    ...(assistant && { assistant }),
  }).toString();
  return (
    // Not a page of ours: it answers with a redirect to Steam.
    <a
      href={`/api/connect/steam/start${asked && `?${asked}`}`}
      rel="nofollow"
      onClick={() => setOpening(true)}
      aria-busy={opening}
      className={buttonClass(look, className)}
    >
      {opening ? t("connections.steamOpening") : children}
    </a>
  );
}
