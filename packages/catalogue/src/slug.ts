const joined = (letters: string) => letters.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A name as the end of an address: "Pokémon Red & Blue" is "pokemon-red-blue". */
export const slugify = (name: string) =>
  joined(
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{Mark}/gu, ""),
  );

/**
 * A studio's. An accent becomes a dash ("ubisoft-montre-al"), as when the first ones were stored:
 * they're found again by it, so writing it any better would give those studios a second page.
 */
export const studioSlug = (name: string) => joined(name.toLowerCase().normalize("NFKD"));
