import { groupFeed, listFeed } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { z } from "zod";
import { ActivityGroup } from "@/components/save/activity-card";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";

export const metadata: Metadata = { title: t("feed.pageTitle"), robots: { index: false } };

const PAGE_SIZE = 24;

/** Everything the people you follow logged; the home page only has the latest few. */
export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ after?: string }>;
}) {
  const viewer = await requireViewer("/feed");
  const { after } = firstValues(await searchParams);
  const cursor = z.uuid().safeParse(after).data;
  const rows = await listFeed(getDb(), viewer.id, {
    after: cursor,
    limit: PAGE_SIZE + 1,
    safety: socialAvailable(),
  });
  const items = rows.slice(0, PAGE_SIZE);
  const last = rows.length > PAGE_SIZE ? items.at(-1) : undefined;
  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <h1 className="text-3xl font-bold">{t("feed.pageTitle")}</h1>
          <p className="mt-2 text-ink-muted">{t("feed.pageLead")}</p>
        </header>
        {items.length === 0 && !cursor ? (
          <EmptyState
            title={t("feed.empty")}
            action={
              <Link href="/people" className={buttonClass("primary")}>
                {t("feed.findPeople")}
              </Link>
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-4">
            {groupFeed(items).map((group) => (
              <li key={group[0]?.saveId}>
                <ActivityGroup items={group} viewerId={viewer.id} />
              </li>
            ))}
          </ul>
        )}
        {last ? (
          <Link href={`/feed?after=${last.saveId}`} className={buttonClass("secondary")}>
            {t("feed.older")}
          </Link>
        ) : items.length > 0 || cursor ? (
          <p className="font-mono text-xs text-ink-muted">{t("feed.end")}</p>
        ) : null}
      </div>
    </PageTransition>
  );
}
