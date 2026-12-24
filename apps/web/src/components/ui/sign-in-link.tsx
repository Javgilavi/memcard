"use client";

import { useRouter } from "next/navigation";
import { type ComponentProps, useState } from "react";
import Link from "./link";

const PLAIN = "/sign-in";

/**
 * "Sign in" from somewhere a visitor should come back to: `next`, or the page they are on.
 *
 * The page itself only says `/sign-in`. Where to return is added once someone is about to use the
 * link, because written out it would give each of the 175,000 games its own sign-in address, and
 * crawlers follow every address they find. Without scripts it still signs in, and ends up at home.
 */
export function SignInLink({
  next,
  onMouseEnter,
  onTouchStart,
  onFocus,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { next?: string }) {
  const router = useRouter();
  const [href, setHref] = useState(PLAIN);
  const withReturn = () =>
    `${PLAIN}?next=${encodeURIComponent(next ?? `${window.location.pathname}${window.location.search}`)}`;
  return (
    <Link
      {...props}
      href={href}
      onMouseEnter={(e) => {
        setHref(withReturn());
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        setHref(withReturn());
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setHref(withReturn());
        onFocus?.(e);
      }}
      onClick={(e) => {
        onClick?.(e);
        // Assistive tools can click without touching or focusing the link first.
        const wanted = withReturn();
        if (e.defaultPrevented || href === wanted) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        router.push(wanted);
      }}
    />
  );
}
