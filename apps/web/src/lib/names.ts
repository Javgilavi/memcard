import { t } from "./i18n";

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
