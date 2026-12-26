"use client";

import type { PersonBrief } from "@memcard/core";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { loadPlayedWithAction } from "@/app/saves/[id]/actions";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";
import { FieldError } from "../ui/primitives";

/**
 * Who a save was played with, in its form. Only those already named are there from the start: the
 * people who follow the player are asked for with a button, so most saves never wait for them.
 */
export function PlayedWithField({
  gameId,
  named = [],
  chosen,
  error,
}: {
  gameId: string;
  /** Those named already, or suggested. */
  named?: PersonBrief[];
  /** Who is ticked at first, by id. */
  chosen: string[];
  error?: string;
}) {
  const [others, setOthers] = useState<PersonBrief[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const field = useRef<HTMLFieldSetElement>(null);
  const asked = useRef(false);
  const people = [...named, ...(others ?? [])];
  /** Chosen in a draft, and not here yet. */
  const missing = others ? [] : chosen.filter((id) => !named.some((person) => person.id === id));

  const load = () =>
    startTransition(async () => {
      try {
        const found = await loadPlayedWithAction(gameId);
        setOthers(found.filter(({ id }) => !named.some((person) => person.id === id)));
        setFailed(false);
      } catch (error) {
        unstable_rethrow(error);
        setFailed(true);
      }
    });

  const loadMissing = useEffectEvent(() => {
    if (missing.length > 0) load();
  });
  useEffect(() => loadMissing(), []);

  // The button they pressed is gone: on to the first of those it brought, or to why there are none.
  useEffect(() => {
    if (others === null || !asked.current) return;
    field.current?.querySelector<HTMLElement>("[data-first]")?.focus();
  }, [others]);

  return (
    <fieldset ref={field} className="min-w-0">
      <legend className="text-sm font-semibold">{t("save.playedWith.title")}</legend>
      {/* Says that it was asked: nobody chosen means nobody, and not "leave them". */}
      <input type="hidden" name="playedWithAsked" value="on" />
      {missing.map((id) => (
        <input key={id} type="hidden" name="playedWith" value={id} />
      ))}
      {people.length > 0 ? (
        <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto border border-line">
          {people.map((person) => (
            <li key={person.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-paper">
                <input
                  type="checkbox"
                  name="playedWith"
                  value={person.id}
                  defaultChecked={chosen.includes(person.id)}
                  data-first={person === others?.[0] || undefined}
                  className="size-5 shrink-0 accent-signal"
                />
                <Avatar user={person} size={28} />
                <span className="min-w-0 flex-1 truncate font-semibold">{person.name}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {others === null ? (
        <button
          type="button"
          onClick={() => {
            asked.current = true;
            load();
          }}
          className="mt-1 inline-flex min-h-6 items-center text-sm font-semibold text-signal-text hover:underline"
        >
          {pending
            ? t("save.playedWith.loading")
            : `+ ${t(named.length > 0 ? "save.playedWith.more" : "save.playedWith.add")}`}
        </button>
      ) : (
        <p
          // Without others to choose from, this is what the button brought.
          data-first={others.length === 0 || undefined}
          tabIndex={others.length === 0 ? -1 : undefined}
          className="mt-1.5 text-sm text-ink-muted"
        >
          {t(
            people.length === 0
              ? "save.playedWith.nobody"
              : others.length === 0
                ? "save.playedWith.nobodyElse"
                : "save.playedWith.hint",
          )}
        </p>
      )}
      <FieldError message={error ?? (failed ? t("errors.offline") : undefined)} />
    </fieldset>
  );
}
