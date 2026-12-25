import { Fragment } from "react";
import Link from "@/components/ui/link";

/** The studios credited on a game, each leading to its page. */
export function StudioLinks({ studios }: { studios: { slug: string; name: string }[] }) {
  return studios.map((studio, i) => (
    <Fragment key={studio.slug}>
      {i > 0 ? ", " : ""}
      <Link
        href={`/studios/${studio.slug}`}
        className="underline decoration-line underline-offset-4 hover:text-signal-text hover:decoration-current"
      >
        {studio.name}
      </Link>
    </Fragment>
  ));
}
