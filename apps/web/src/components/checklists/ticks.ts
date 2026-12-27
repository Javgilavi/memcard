import { useMemo, useSyncExternalStore } from "react";

/**
 * The games that someone without an account ticked, in any of the checklists. They live in their
 * browser only (its storage can be blocked, and then they last as long as the page) and move to
 * their library when they sign in.
 */
const KEY = "memcard:ticked";

let unsaved = "";
const listeners = new Set<() => void>();

function stored() {
  try {
    return localStorage.getItem(KEY) ?? unsaved;
  } catch {
    return unsaved;
  }
}

function parse(text: string): string[] {
  try {
    const ids: unknown = JSON.parse(text || "[]");
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  unsaved = ids.length > 0 ? JSON.stringify(ids) : "";
  try {
    if (unsaved) localStorage.setItem(KEY, unsaved);
    else localStorage.removeItem(KEY);
  } catch {}
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab's.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const allTicks = () => parse(stored());
export const forgetTicks = () => write([]);

export function setTick(gameId: string, ticked: boolean) {
  const others = allTicks().filter((id) => id !== gameId);
  write(ticked ? [...others, gameId] : others);
}

/** Empty on the server, and until the page is ready. */
export function useTicks(): ReadonlySet<string> {
  const text = useSyncExternalStore(subscribe, stored, () => "");
  return useMemo(() => new Set(parse(text)), [text]);
}
