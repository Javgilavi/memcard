import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { MarkChangelogSeen } from "@/components/updates/mark-seen";
import { latestChangelogId, resolveLinks, sortedChangelog } from "@/content/updates";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { openGraphBase } from "@/lib/site";

const title = t("updates.changelog");
const description = t("updates.changelogDescription");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/changelog" },
  openGraph: { ...openGraphBase, title, description, url: "/changelog" },
};

/** "What's new": the changelog kept in content/updates.ts, newest first. */
export default async function ChangelogPage() {
  const viewer = await getViewer();
  const entries = sortedChangelog();
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mt-1 text-ink-muted">{t("updates.changelogIntro")}</p>
        </div>
        <ol className="space-y-6">
          {entries.map((entry) => {
            const links = resolveLinks(entry.links, viewer?.handle ?? null);
            return (
              <li key={entry.id}>
                <article
                  aria-labelledby={`entry-${entry.id}`}
                  className="border border-line bg-surface p-4 sm:p-5"
                >
                  <time dateTime={entry.date} className="font-mono text-xs text-ink-muted">
                    {formatDate(entry.date)}
                  </time>
                  <h2 id={`entry-${entry.id}`} className="mt-1 text-xl font-bold">
                    {entry.title}
                  </h2>
                  <div className="mt-2 space-y-2">
                    {entry.lines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  {links.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      {links.map((link) => (
                        <li key={link.href}>
                          <Link
                            href={link.href}
                            className="font-semibold text-signal-text hover:underline"
                          >
                            {`${link.label} →`}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ol>
        <p>
          <Link href="/roadmap" className="font-semibold text-signal-text hover:underline">
            {`${t("updates.seeRoadmap")} →`}
          </Link>
        </p>
      </div>
      <MarkChangelogSeen latestId={latestChangelogId()} />
    </PageTransition>
  );
}
