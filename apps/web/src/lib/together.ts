import "server-only";
import { findCompanions, type WayToPlay } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { t } from "./i18n";
import { socialAvailable } from "./social-availability";

/** The page about these players' games: `/together/ana+luis`. */
export const togetherPath = (handles: string[], how?: WayToPlay) =>
  `/together/${handles.join("+")}${how ? `?how=${how}` : ""}`;

/**
 * The players such an address names. Whoever reads it is always one of them, named or not, so the
 * same link works for everyone in the group. Some apps turn the plus of a link into a space.
 */
export const loadParty = cache((address: string, viewerId: string | null) =>
  findCompanions(getDb(), viewerId, decodeURIComponent(address).split(/[+ ]/), {
    safety: socialAvailable(),
  }),
);

/** "you and Ana", "you, Ana and Luis", "you, Ana, Luis and 4 more". */
export function namesOf(people: { name: string }[], { withYou = false } = {}) {
  const names = people.map(({ name }) => name);
  if (withYou) names.unshift(t("together.yourself"));
  const shown =
    names.length > 4
      ? [...names.slice(0, 3), t("together.more", { count: names.length - 3 })]
      : names;
  return new Intl.ListFormat("en-GB").format(shown);
}
