"use client";

import { useEffect } from "react";

/** Puts the cursor in the header's search box, on the page that is there for searching. */
export function FocusSearch() {
  useEffect(() => {
    document.querySelector<HTMLInputElement>("header input[name=q]")?.focus();
  }, []);
  return null;
}
