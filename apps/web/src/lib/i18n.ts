import en from "@/messages/en.json";

type Messages = typeof en;
type Paths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Paths<Messages>;

/** Keys that come as a pair: `replies` ("{count} replies") and `repliesOne` ("1 reply"). */
export type CountKey = {
  [K in MessageKey]: `${K}One` extends MessageKey ? K : never;
}[MessageKey];

/**
 * Looks up an interface string and fills `{placeholders}`. English only for
 * now; adding a language means adding a messages file and choosing it here.
 */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  const value = key.split(".").reduce<unknown>((node, part) => {
    return typeof node === "object" && node !== null
      ? (node as Record<string, unknown>)[part]
      : undefined;
  }, en);
  if (typeof value !== "string") return key;
  return value.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

/** Like `t`, for a number of things: picks the `One` text when there is exactly one. */
export function tn(key: CountKey, count: number, vars: Record<string, string | number> = {}) {
  return t(count === 1 ? (`${key}One` as MessageKey) : key, { count, ...vars });
}
