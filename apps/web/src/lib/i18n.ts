import en from "@/messages/en.json";

type Messages = typeof en;
type Paths<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

export type MessageKey = Paths<Messages>;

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
