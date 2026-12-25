/** Postgres refuses a zero byte in text, and only scanners send one (`?q=%00`). */
export const withoutZeroBytes = (value: string) => value.replaceAll("\0", "");

/**
 * A page's query with one value per name, safe to hand to the database. Next hands over an array
 * when a name is repeated (`?q=a&q=b`), whatever the page's types say, and string methods then
 * crash the page.
 */
export function firstValues<T extends object>(params: T): T {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => {
      const first = Array.isArray(value) ? value[0] : value;
      return [key, typeof first === "string" ? withoutZeroBytes(first) : first];
    }),
  ) as T;
}

/** The page of a long list that an address asks for (`?page=2`), the first unless it says so. */
export const pageNumber = (value: string | undefined) =>
  Math.max(1, Math.min(1000, Math.trunc(Number(value)) || 1));

/** One value from an API address's query, or undefined when it isn't there. */
export function queryValue(params: URLSearchParams, name: string) {
  const value = params.get(name);
  return value === null ? undefined : withoutZeroBytes(value);
}
