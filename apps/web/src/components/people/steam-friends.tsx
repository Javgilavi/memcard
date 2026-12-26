"use client";

import type { SteamFriend, TasteMatch } from "@memcard/core"; // type-only: erased at build
import { useState } from "react";
import {
  findSteamFriendsAction,
  followPersonAction,
  stopBeingFoundAction,
} from "@/app/people/actions";
import { t, tn } from "@/lib/i18n";
import { FollowButton } from "../profile/follow-button";
import { buttonClass } from "../ui/primitives";
import { ShareButton } from "../ui/share-button";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";
import { PersonCard } from "./person-card";

export type SteamFriendsResult =
  | { status: "ok" | "private"; people: (SteamFriend & { match?: TasteMatch })[] }
  | { status: "error"; message: string };

/**
 * Looks for the player's Steam friends here when they press the button, and only then: nothing is
 * kept, so the list is there until they leave the page.
 */
export function SteamFriends({ handle, findable }: { handle: string; findable: boolean }) {
  const toast = useToast();
  const [looking, look] = useSend();
  const [result, setResult] = useState<Exclude<SteamFriendsResult, { status: "error" }>>();
  // Followed or not since the list arrived.
  const [followed, setFollowed] = useState<Record<string, boolean>>({});

  const find = () =>
    look(async () => {
      const found = await findSteamFriendsAction();
      if (found.status === "error") return { ok: false, message: found.message };
      setFollowed({});
      setResult(found);
    });
  const stop = () =>
    look(async () => {
      await stopBeingFoundAction();
      setResult(undefined);
      toast(t("people.steamStopped"));
    });

  return (
    <div className="space-y-4">
      <div role="status">
        {result === undefined ? (
          <p className="max-w-2xl text-ink-muted">{t("people.steamBody")}</p>
        ) : result.people.length > 0 ? (
          <p className="font-semibold">{tn("people.steamFound", result.people.length)}</p>
        ) : (
          <p className="max-w-2xl text-ink-muted">
            {t(result.status === "private" ? "people.steamPrivate" : "people.steamNone")}
          </p>
        )}
      </div>
      {result && result.people.length > 0 ? (
        <ul className="appear grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {result.people.map((person) => (
            <li key={person.id}>
              <PersonCard
                person={person}
                reason={t("people.steamName", { name: person.steamName })}
                match={person.match}
                action={
                  <FollowButton
                    following={followed[person.id] ?? person.following}
                    name={person.name}
                    toggle={async (follow) => {
                      const answer = await followPersonAction(person.id, follow);
                      if (answer.ok) setFollowed((all) => ({ ...all, [person.id]: follow }));
                      return answer;
                    }}
                  />
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={find}
          disabled={looking}
          aria-busy={looking}
          className={buttonClass(result || findable ? "secondary" : "primary")}
        >
          {looking
            ? t("people.steamLooking")
            : t(result || findable ? "people.steamAgain" : "people.steamFind")}
        </button>
        {result && result.people.length === 0 ? (
          <ShareButton
            path={`/u/${handle}`}
            text={t("people.inviteText")}
            label={t("people.inviteButton")}
          />
        ) : null}
      </div>
      <p className="max-w-2xl text-xs text-ink-muted">
        {result || findable ? (
          <>
            {t("people.steamOn")}{" "}
            <button
              type="button"
              onClick={stop}
              disabled={looking}
              className="font-semibold text-signal-text underline"
            >
              {t("people.steamStop")}
            </button>
          </>
        ) : (
          t("people.steamFine")
        )}
      </p>
    </div>
  );
}
