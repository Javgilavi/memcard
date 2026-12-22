import { listDiary } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DiaryList } from "@/components/profile/diary-list";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { socialAvailable } from "@/lib/social-availability";
import { loadProfile } from "../load";

const PAGE_SIZE = 50;

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ before?: string; after?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("diary.title", { name: profile.name }) } : {};
}

export default async function DiaryPage({ params, searchParams }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const { before, after } = firstValues(await searchParams);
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

/**
 * Pages end on a whole day, so a day's entries are never split across pages
 * (`before` is exclusive, hence the day after the cut). A day longer than a
 * page (an import) continues after its last shown entry instead.
 */
function paginate<T extends { id: string; day: string }>(entries: T[]) {
  const firstHidden = entries[PAGE_SIZE];
  if (!firstHidden) return { page: entries, next: undefined };
  const shown = entries.slice(0, PAGE_SIZE);
  const whole = shown.filter((e) => e.day !== firstHidden.day);
  if (whole.length === 0) return { page: shown, next: `after=${shown[shown.length - 1]?.id}` };
  const next = new Date(`${firstHidden.day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { page: whole, next: `before=${next.toISOString().slice(0, 10)}` };
}
