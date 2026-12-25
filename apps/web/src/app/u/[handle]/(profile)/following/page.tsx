import { listFollowing } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PeopleList } from "@/components/profile/people-list";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { viewerMatches } from "@/lib/taste";
import { loadProfile } from "../../load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: t("profile.followingBy", { name: profile.name }) } : {};
}

export default async function FollowingPage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const people = await listFollowing(getDb(), profile.id);
  const matches = await viewerMatches(people);
  return (
    <PageTransition>
      <section className="space-y-4">
        <h2 className="text-xl font-bold">{t("profile.followingBy", { name: profile.name })}</h2>
        <PeopleList people={people} matches={matches} emptyTitle={t("profile.noFollowing")} />
      </section>
    </PageTransition>
  );
}
