import type { Companion, PersonBrief, WayToPlay } from "@memcard/core";
import { CardScroller } from "@/components/ui/card-scroller";
import Link from "@/components/ui/link";
import { TAB_TRANSITION } from "@/components/ui/transitions";
import { t, tn } from "@/lib/i18n";
import { togetherPath } from "@/lib/together";
import { Avatar } from "../profile/avatar";

const item = "w-20 shrink-0 text-center";
const face = "relative inline-block";

/** What a tap on someone does: takes them out of the group, or adds them. */
function Badge({ chosen }: { chosen: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border-2 border-paper font-mono text-xs leading-none font-bold ${chosen ? "bg-ink text-paper" : "bg-signal text-on-signal"}`}
    >
      {chosen ? "×" : "+"}
    </span>
  );
}

/**
 * Who's playing, face by face: the player and the ones they chose, and then the other people they
 * follow, to add them with a tap. Links, so a group has its own address to send around.
 */
export function Party({
  viewer,
  people,
  companions,
  how,
  full,
}: {
  viewer: PersonBrief;
  /** Playing with the viewer. */
  people: PersonBrief[];
  /** Everyone they follow. */
  companions: Companion[];
  how?: WayToPlay;
  /** Nobody else fits. */
  full: boolean;
}) {
  const handles = people.map(({ handle }) => handle);
  const games = new Map(companions.map((person) => [person.id, person.games]));
  const others = companions.filter(({ handle }) => !handles.includes(handle));
  const link = (person: PersonBrief, chosen: boolean) => {
    const left = handles.filter((handle) => handle !== person.handle);
    const count = games.get(person.id);
    return (
      <li key={person.id} className={item}>
        <Link
          href={
            chosen
              ? left.length > 0
                ? togetherPath(left, how)
                : "/together"
              : togetherPath([...handles, person.handle], how)
          }
          // One left: that's back to choosing, a page of its own.
          scroll={chosen && left.length === 0}
          transitionTypes={chosen && left.length === 0 ? undefined : TAB_TRANSITION}
          className="group block"
        >
          <span className="sr-only">{chosen ? t("together.remove") : t("together.add")} </span>
          <span className={face}>
            <Avatar
              user={person}
              size={56}
              className={`transition ${chosen ? "ring-2 ring-signal ring-offset-2 ring-offset-paper" : "group-hover:-translate-y-0.5"}`}
            />
            <Badge chosen={chosen} />
          </span>
          <span className="mt-2 block truncate text-sm font-semibold">{person.name}</span>
          {count === undefined ? null : (
            <span className="block font-mono text-xs text-ink-muted">
              {tn("together.sharedCount", count)}
            </span>
          )}
        </Link>
      </li>
    );
  };
  return (
    <CardScroller className="-mx-4 scroll-px-4 px-4 pt-2">
      <li className={item}>
        <span className={face}>
          <Avatar
            user={viewer}
            size={56}
            className="ring-2 ring-signal ring-offset-2 ring-offset-paper"
          />
        </span>
        <span className="mt-2 block truncate text-sm font-semibold">{t("together.you")}</span>
      </li>
      {people.map((person) => link(person, true))}
      {full ? null : others.map((person) => link(person, false))}
    </CardScroller>
  );
}
