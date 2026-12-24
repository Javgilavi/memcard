"use client";

import NextLink from "next/link";
import { type ComponentProps, useState } from "react";

/**
 * Every link inside the site. Next's own link prepares its page as soon as it scrolls into view,
 * which made one look at Browse cost 120 requests to the server. This one waits until someone
 * is about to use it: the pointer reaches it, a finger touches it, or the keyboard focuses it.
 */
export default function Link({
  prefetch = null,
  onMouseEnter,
  onTouchStart,
  onFocus,
  ...props
}: ComponentProps<typeof NextLink>) {
  const [wanted, setWanted] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={wanted ? prefetch : false}
      onMouseEnter={(e) => {
        setWanted(true);
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        setWanted(true);
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setWanted(true);
        onFocus?.(e);
      }}
    />
  );
}
