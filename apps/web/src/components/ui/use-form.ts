"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { type FormEvent, useActionState, useLayoutEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/actions";
import { forgetDraft, keepDraft, readDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";

/** In place of the server's answer, when it never came: what happened. */
interface Unanswered {
  ok: false;
  message: string;
  fields?: undefined;
}

/**
 * A form that keeps what's in it until the server has it. React empties a form after each send,
 * also when it failed, so a wrong date, a name that's taken or a lost connection would take a whole
 * review with it. Spread `form` on the `<form>`.
 *
 * With a `name`, what's written in it also outlives the page (lib/drafts.ts): its fields go inside
 * something with `draft.key`, with their defaults from `draft.typed` and `draft.ticked`, next to a
 * `<DraftNotice>`.
 */
export function useForm<A extends NonNullable<FormState>>(
  action: (last: A | null, data: FormData) => Promise<A | null>,
  name?: string,
) {
  const { ref, forget, startOver, draft } = useDraft(name);
  const failed = useRef(false);
  const [state, formAction, pending] = useActionState<A | Unanswered | null, FormData>(
    async (last, data) => {
      const answer = await send(() => action(last as A | null, data), forget);
      failed.current = answer?.ok === false;
      if (answer?.ok) startOver();
      return answer;
    },
    null,
  );
  const errors: Record<string, string> = state?.fields ?? {};
  return {
    form: {
      ref,
      action: formAction,
      onReset: (event: FormEvent<HTMLFormElement>) => {
        if (failed.current) event.preventDefault();
      },
    },
    state,
    pending,
    /** What's wrong with each field, by its name. */
    errors,
    /** What's wrong, when it isn't about a field. */
    problem:
      state?.ok === false && Object.keys(errors).length === 0
        ? (state.message ?? t("errors.generic"))
        : undefined,
    draft,
  };
}

/** Sends a form. `onLeaving`: the server has it, and the answer is another page. */
async function send<A extends NonNullable<FormState>>(
  run: () => Promise<A | null>,
  onLeaving: () => void,
): Promise<A | Unanswered | null> {
  try {
    return await run();
  } catch (error) {
    // Going to another page is an error too: one that Next deals with. To sign in means that the
    // session had ended, and the server doesn't have the form.
    const [kind, , page] = String((error as { digest?: string })?.digest).split(";");
    if (kind === "NEXT_REDIRECT" && !page?.startsWith("/sign-in")) onLeaving();
    unstable_rethrow(error);
    // The page is from before the site changed.
    if (unstable_isUnrecognizedActionError(error))
      return { ok: false, message: t("errors.outdated") };
    // What fetch() throws when there's no connection.
    if (error instanceof TypeError) return { ok: false, message: t("errors.offline") };
    return { ok: false, message: t("errors.generic") };
  }
}

/** What's in the big fields of a form: the only ones worth keeping a draft for. */
const texts = (
  form: HTMLFormElement,
  read = (field: HTMLTextAreaElement): unknown => field.value,
) => [...form.querySelectorAll("textarea")].map(read).join("\n");

export type Draft = ReturnType<typeof useDraft>["draft"];

/** Keeps a form's draft while something is written in it, and finds the one that was left. */
function useDraft(name: string | undefined) {
  const ref = useRef<HTMLFormElement>(null);
  const touched = useRef(false);
  const [found, setFound] = useState<FormData | null>(null);

  // A layout effect, so that the last look at the form comes before it's gone.
  useLayoutEffect(() => {
    const form = ref.current;
    // Without one, the review can't be written at the moment.
    if (!name || !form?.querySelector("textarea")) return;
    const start = texts(form, (field) => field.defaultValue);
    const left = readDraft(name);
    // Not over what somebody quick wrote while the page was waking up. Going back, the browser puts
    // some of the draft in the form by itself.
    const now = texts(form);
    if (left && (now === start || now === texts(form, (field) => left.get(field.name))))
      setFound(left);
    const keep = () => {
      if (!touched.current) return;
      if (texts(form) === start) forgetDraft(name);
      else keepDraft(name, new FormData(form));
    };
    const onInput = () => {
      touched.current = true;
      keep();
    };
    form.addEventListener("input", onInput);
    // Not every field says when it changes (the rating doesn't): look again before leaving.
    document.addEventListener("visibilitychange", keep);
    return () => {
      form.removeEventListener("input", onInput);
      document.removeEventListener("visibilitychange", keep);
      keep();
    };
  }, [name]);

  function forget() {
    touched.current = false;
    if (name) forgetDraft(name);
  }

  function startOver() {
    forget();
    setFound(null);
  }

  return {
    ref,
    forget,
    startOver,
    draft: {
      found: found !== null,
      /** Changes when a draft turns up or goes, for the fields to start again. */
      key: found ? "draft" : "start",
      typed: (field: string, start = "") => {
        const value = found?.get(field);
        return typeof value === "string" ? value : start;
      },
      ticked: (field: string, start = false) => (found ? found.has(field) : start),
      /** Which are ticked of several with the same name. */
      picked: (field: string, start: string[] = []) => found?.getAll(field).map(String) ?? start,
      discard() {
        startOver();
        // The button they pressed goes too.
        requestAnimationFrame(() => ref.current?.querySelector("textarea")?.focus());
      },
    },
  };
}
