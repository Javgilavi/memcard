import { getBadges } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeTile } from "@/components/profile/badge-tile";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("badges.title", { name: profile.name }) } : MISSING;
}

/** Every badge, earned ones first, with progress on the rest. */
export default async function BadgesPage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const [badges, viewer] = await Promise.all([getBadges(getDb(), profile.id), getViewer()]);
  const earned = badges.filter((b) => b.earned);
  const locked = badges.filter((b) => !b.earned);

  return (
    <PageTransition>
      <div className="space-y-8">
        <h2 className="text-2xl font-bold">{t("badges.title", { name: profile.name })}</h2>
        <section aria-labelledby="badges-earned" className="space-y-3">
          <h3 id="badges-earned" className="font-display text-lg font-bold">
            {t("badges.earned", { count: earned.length, total: badges.length })}
          </h3>
          {earned.length === 0 ? (
            <p className="text-ink-muted">
              {t(viewer?.id === profile.id ? "badges.noneMine" : "badges.none")}
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {earned.map((badge) => (
                <li key={badge.id}>
                  <BadgeTile badge={badge} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {locked.length > 0 ? (
          <section aria-labelledby="badges-locked" className="space-y-3">
            <h3 id="badges-locked" className="font-display text-lg font-bold">
              {t("badges.toGo")}
            </h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {locked.map((badge) => (
                <li key={badge.id}>
                  <BadgeTile badge={badge} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </PageTransition>
  );
}
