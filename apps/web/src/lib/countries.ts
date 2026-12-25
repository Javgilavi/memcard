import { COUNTRIES } from "@memcard/core";

const NAMES = new Intl.DisplayNames("en", { type: "region" });

/** "Spain", for "ES". */
export const countryName = (code: string) => NAMES.of(code) ?? code;

/** Every country, by its name. */
export const countryOptions = () =>
  COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  );

/**
 * Where someone probably is, to offer it first: by where they connect from (Vercel says), or by
 * the language of their browser ("es-MX"). Nothing is kept until they choose.
 */
export function guessCountry(headers: Pick<Headers, "get">) {
  const known = (code: string | null | undefined) =>
    code && COUNTRIES.includes(code.toUpperCase()) ? code.toUpperCase() : undefined;
  const language = headers.get("accept-language")?.match(/^[a-z]{2,3}-([a-z]{2})\b/i)?.[1];
  return known(headers.get("x-vercel-ip-country")) ?? known(language) ?? "US";
}
