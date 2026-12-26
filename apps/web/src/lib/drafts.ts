import { useSyncExternalStore } from "react";

/**
 * What somebody is writing in a form, kept in this tab until the server has it: phones forget a
 * page that's in the background, a link gets tapped by accident, a session ends halfway. It goes
 * with the tab, and with signing out.
 */
const PREFIX = "memcard:draft:";
/** The note of the timer (components/playing), which has to outlive the tab. */
export const PLAYING_NOTE = "memcard:playing-note";
/** Hears about every change, for `useDraftLeft`. */
const changes = new EventTarget();

/** A form's fields, in the order of the page. */
type Fields = [name: string, value: string][];

export function readDraft(name: string): FormData | null {
  try {
    const kept: Fields | null = JSON.parse(sessionStorage.getItem(PREFIX + name) ?? "null");
    if (!kept) return null;
    const draft = new FormData();
    for (const [field, value] of kept) draft.append(field, value);
    return draft;
  } catch {
    // Storage can be blocked: there's nothing to go on from.
    return null;
  }
}

export function keepDraft(name: string, draft: FormData) {
  // Neither files nor what React puts in a form for itself.
  const fields = [...draft].filter(
    (field): field is Fields[number] => typeof field[1] === "string" && !field[0].startsWith("$"),
  );
  try {
    sessionStorage.setItem(PREFIX + name, JSON.stringify(fields));
  } catch {
    // Storage can be blocked or full: what they write is still in the page.
  }
  changes.dispatchEvent(new Event("change"));
}

export function forgetDraft(name: string) {
  try {
    sessionStorage.removeItem(PREFIX + name);
  } catch {
    // Storage can be blocked: nothing was kept.
  }
  changes.dispatchEvent(new Event("change"));
}

/** Everything they were writing, when they sign out: others may use this browser. */
export function forgetWriting() {
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
    localStorage.removeItem(PLAYING_NOTE);
  } catch {
    // Storage can be blocked: nothing was kept.
  }
}

function listen(onChange: () => void) {
  changes.addEventListener("change", onChange);
  return () => changes.removeEventListener("change", onChange);
}

/** Whether something was left half written, for the button that opens a form to say so. */
export const useDraftLeft = (name: string) =>
  useSyncExternalStore(
    listen,
    () => readDraft(name) !== null,
    () => false,
  );
