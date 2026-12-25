import "server-only";
import { getStudio, type Studio } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { gameCount } from "@/components/list/list-card";

/** The studio in the address, once per request. */
export const loadStudio = cache((slug: string) => getStudio(getDb(), slug));

/** "9 games · 1994–2024", as far as we know. */
export function studioFacts({ games, from, to }: Studio) {
  const years = from === null ? null : from === to ? from : `${from}–${to}`;
  return [gameCount(games), years].filter(Boolean).join(" · ");
}
