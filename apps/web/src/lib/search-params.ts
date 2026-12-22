/**
 * A page's query with one value per name. Next hands over an array when a name is repeated
 * (`?q=a&q=b`), whatever the page's types say, and string methods then crash the page.
 */
export function firstValues<T extends object>(params: T): T {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  ) as T;
}
