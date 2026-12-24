import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { Avatar } from "../profile/avatar";

export interface PersonCardData {
  id: string;
  handle: string;
  name: string;
  image: string | null;
  playing: { title: string; slug: string } | null;
}

/** A player: picture, name, why they're here, what they're playing, and a follow button. */
export function PersonCard({
  person,
  reason,
  action,
}: {
  person: PersonCardData;
  reason?: string;
  action?: ReactNode;
}) {
  return (
    <div className="notch flex h-full items-start gap-3 border border-line bg-surface/80 p-3">
      <Link href={`/u/${person.handle}`} className="shrink-0" tabIndex={-1} aria-hidden="true">
        <Avatar user={person} size={48} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link
          href={`/u/${person.handle}`}
          className="block truncate font-display font-bold hover:text-signal-text"
        >
          {person.name}
        </Link>
        <span className="block truncate font-mono text-xs text-ink-muted">@{person.handle}</span>
        {reason ? <span className="mt-1 block text-xs text-ink-muted">{reason}</span> : null}
        {person.playing ? (
          <span className="mt-1 block truncate text-sm">
            <span className="text-ink-muted">{t("people.playingLabel")} </span>
            <Link href={`/games/${person.playing.slug}`} className="font-semibold hover:underline">
              {person.playing.title}
            </Link>
          </span>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
