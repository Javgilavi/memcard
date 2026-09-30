import Link from "next/link";
import type { CSSProperties } from "react";
import { EmptyState } from "../ui/empty-state";
import { Avatar } from "./avatar";

interface Person {
  id: string;
  handle: string;
  name: string;
  image: string | null;
  bio: string;
}

/** A list of people with their avatar and bio, each linking to their profile. */
export function PeopleList({ people, emptyTitle }: { people: Person[]; emptyTitle: string }) {
  if (people.length === 0) return <EmptyState title={emptyTitle} />;
  return (
    <ul className="stagger grid gap-3 sm:grid-cols-2">
      {people.map((person, i) => (
        <li key={person.id} style={{ "--i": i } as CSSProperties}>
          <Link
            href={`/u/${person.handle}`}
            className="flex items-center gap-3 border border-line bg-surface/80 p-3 transition hover:-translate-y-0.5 hover:border-ink-muted/50"
          >
            <Avatar user={person} size={44} />
            <span className="min-w-0">
              <span className="block font-display font-bold">{person.name}</span>
              <span className="block truncate text-sm text-ink-muted">
                {person.bio || `@${person.handle}`}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
