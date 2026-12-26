import { listFollowers } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PeopleList } from "@/components/profile/people-list";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { MISSING } from "@/lib/missing";
import { getViewer } from "@/lib/session";
import { viewerMatches } from "@/lib/taste";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("profile.followersOf", { name: profile.name }) } : MISSING;
}

export default async function FollowersPage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const people = await listFollowers(getDb(), profile.id);
  const [matches, viewer] = await Promise.all([viewerMatches(people), getViewer()]);
  const isMe = viewer?.id === profile.id;
  return (
    <PageTransition>
      <section className="space-y-4">
        <h2 className="text-xl font-bold">{t("profile.followersOf", { name: profile.name })}</h2>
        {people.length > 0 ? (
          <PeopleList people={people} matches={matches} />
        ) : (
          <EmptyState
            title={t("profile.noFollowers")}
            body={isMe ? t("profile.noFollowersMine") : undefined}
            action={
              isMe ? (
                <Link href="/people" className={buttonClass("primary")}>
                  {t("people.title")}
                </Link>
              ) : undefined
            }
          />
        )}
      </section>
    </PageTransition>
  );
}
