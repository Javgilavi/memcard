import type { GroupBrief, GroupYears } from "@memcard/core";
import { gameCount } from "@/components/list/list-card";
import { Mono } from "@/components/ui/primitives";
import { ShareButton } from "@/components/ui/share-button";

/** "9 games · 1994–2024", as far as we know. */
export function groupFacts({ games, from, to }: Pick<GroupBrief, "games"> & GroupYears) {
  const years = from === null ? null : from === to ? from : `${from}–${to}`;
  return [gameCount(games), years].filter(Boolean).join(" · ");
}

/** The top of a page about games that belong together: a studio's or a series'. */
export function GroupHeader({
  kicker,
  group,
  path,
  shareText,
}: {
  /** What kind of group it is. */
  kicker: string;
  group: GroupBrief & GroupYears;
  path: string;
  shareText: string;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="font-mono text-xs tracking-widest text-signal-text uppercase">{kicker}</p>
        <h1 className="font-game text-4xl font-semibold tracking-tight break-words sm:text-5xl">
          {group.name}
        </h1>
        <Mono className="mt-1 block">{groupFacts(group)}</Mono>
      </div>
      <ShareButton path={path} text={shareText} />
    </header>
  );
}
