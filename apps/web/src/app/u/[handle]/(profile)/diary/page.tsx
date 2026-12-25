import { getPlayerToday, listDiary, listPlaySessions } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DiaryList } from "@/components/profile/diary-list";
import { SessionList } from "@/components/profile/session-list";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { TabNav } from "@/components/ui/tab-nav";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { refreshAccountsAfter } from "@/lib/integrations";
import { firstValues } from "@/lib/search-params";
import { getViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../../load";

const PAGE_SIZE = 50;

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ before?: string; after?: string; view?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("diary.title", { name: profile.name }) } : {};
}

export default async function DiaryPage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const { before, after, view } = firstValues(await searchParams);
  if (view === "sessions") return <Sessions profile={profile} after={after} />;
  const validBefore = before && z.iso.date().safeParse(before).success ? before : undefined;
  const validAfter = after && z.uuid().safeParse(after).success ? after : undefined;
  const entries = await listDiary(getDb(), profile.id, {
    before: validBefore,
    after: validAfter,
    limit: PAGE_SIZE + 1,
    safety: socialAvailable(),
  });
  const { page, next } = paginate(entries);

  return (
    <PageTransition>
      <div>
        <h2 className="sr-only">{t("diary.title", { name: profile.name })}</h2>
        <DiaryViews sessions={false} />
        {page.length === 0 ? (
          <EmptyState title={t("diary.empty")} body={t("diary.emptyHint")} />
        ) : (
          <DiaryList entries={page} emptyLabel={t("diary.empty")} />
        )}
        {next ? (
          <Link href={`?${next}`} className={buttonClass("secondary", "mt-6")}>
            {t("diary.older")}
          </Link>
        ) : null}
      </div>
    </PageTransition>
  );
}

/** Saves (what they played) or sessions (when they played it). */
function DiaryViews({ sessions }: { sessions: boolean }) {
  return (
    <div className="mb-6">
      <TabNav
        label={t("sessions.views")}
        variant="pill"
        items={[
          { href: "?", label: t("sessions.viewSaves"), active: !sessions },
          { href: "?view=sessions", label: t("sessions.viewSessions"), active: sessions },
        ]}
      />
    </div>
  );
}

async function Sessions({
  profile,
  after,
}: {
  profile: { id: string; name: string };
  after?: string;
}) {
  const viewer = await getViewer();
  if (viewer?.id === profile.id) refreshAccountsAfter(profile.id);
  const [today, found] = await Promise.all([
    getPlayerToday(getDb(), profile.id),
    listPlaySessions(getDb(), profile.id, {
      viewerId: viewer?.id,
      before: after && z.uuid().safeParse(after).success ? after : undefined,
      limit: PAGE_SIZE + 1,
    }),
  ]);
  const page = found.slice(0, PAGE_SIZE);
  return (
    <PageTransition>
      <div>
        <h2 className="sr-only">{t("diary.title", { name: profile.name })}</h2>
        <DiaryViews sessions />
        {page.length === 0 ? (
          <EmptyState title={t("sessions.empty")} body={t("sessions.emptyHint")} />
        ) : (
          <SessionList sessions={page} today={today} />
        )}
        {found.length > PAGE_SIZE ? (
          <Link
            href={`?view=sessions&after=${page.at(-1)?.id}`}
            className={buttonClass("secondary", "mt-6")}
          >
            {t("diary.older")}
          </Link>
        ) : null}
      </div>
    </PageTransition>
  );
}

/**
 * Pages end on a whole day, so a day's entries are never split across pages
 * (`before` is exclusive, hence the day after the cut). A day longer than a
 * page, and the entries without a day, continue after the last shown one instead.
 */
function paginate<T extends { id: string; day: string | null }>(entries: T[]) {
  const firstHidden = entries[PAGE_SIZE];
  if (!firstHidden) return { page: entries, next: undefined };
  const shown = entries.slice(0, PAGE_SIZE);
  const whole = shown.filter((e) => e.day !== firstHidden.day);
  if (whole.length === 0) return { page: shown, next: `after=${shown.at(-1)?.id}` };
  if (firstHidden.day === null) return { page: whole, next: `after=${whole.at(-1)?.id}` };
  const next = new Date(`${firstHidden.day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { page: whole, next: `before=${next.toISOString().slice(0, 10)}` };
}
