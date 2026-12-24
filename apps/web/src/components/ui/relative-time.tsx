"use client";

import { useEffect, useState } from "react";
import { formatRelative } from "@/lib/format";

/**
 * "3 hours ago", worked out again in the browser: visitors' pages are shared copies that can be
 * minutes old. `children` is the server's wording, shown until then (and without scripts).
 */
export function RelativeTime({ date, children }: { date: string; children: string }) {
  const [text, setText] = useState(children);
  useEffect(() => setText(formatRelative(new Date(date))), [date]);
  return <time dateTime={date}>{text}</time>;
}
