import { Fragment } from "react";
import Link from "@/components/ui/link";

/** The studios or series of a game, one after another, each leading to its page. */
export function GroupLinks({
  base,
  groups,
}: {
  base: "/studios" | "/series";
  groups: { slug: string; name: string }[];
}) {
  return groups.map((group, i) => (
    <Fragment key={group.slug}>
      {i > 0 ? ", " : ""}
      <Link
        href={`${base}/${group.slug}`}
        className="underline decoration-line underline-offset-4 hover:text-signal-text hover:decoration-current"
      >
        {group.name}
      </Link>
    </Fragment>
  ));
}
