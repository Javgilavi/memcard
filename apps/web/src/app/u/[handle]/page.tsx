import { listDiary } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { GameCard } from "@/components/game/game-card";
import { DiaryList } from "@/components/profile/diary-list";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { loadProfile } from "./load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: `${profile.name} (@${profile.handle})` } : {};
}

export default async function ProfilePage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const [recent, viewer] = await Promise.all([
    listDiary(getDb(), profile.id, { limit: 8 }),
    getViewer(),
  ]);
  const slots = [1, 2, 3, 4].map((position) => profile.slots.find((s) => s.position === position));
  const isMe = viewer?.id === profile.id;

  return (
    <PageTransition>
      <div className="space-y-10">
        <section>
          <SectionTitle
            action={
              isMe ? (
                <Link
                  href="/settings#slots"
                  className="text-sm font-semibold text-signal-text hover:underline"
                >
                  {t("profile.editSlots")}
                </Link>
              ) : null
            }
          >
            {t("profile.slots")}
          </SectionTitle>
          {profile.slots.length === 0 ? (
            <EmptyState
              title={t("profile.slotsEmpty")}
              body={isMe ? t("profile.slotsEmptyMine") : undefined}
            />
          ) : (
            <ol className="stagger grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
              {slots.map((slot, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
                <li key={i} style={{ "--i": i } as CSSProperties}>
                  {slot ? (
                    <GameCard game={slot} size="fill" morph />
                  ) : (
                    <div className="notch aspect-[3/4] border-2 border-dashed border-line" />
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
        <section>
          <SectionTitle>{t("profile.recent")}</SectionTitle>
          {recent.length === 0 ? (
            <EmptyState
              title={t("diary.empty")}
              body={isMe ? t("diary.emptyMine") : undefined}
              action={
                isMe ? (
                  <Link href="/games" className={buttonClass("secondary")}>
                    {t("home.heroBrowse")}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <DiaryList entries={recent} emptyLabel={t("diary.empty")} />
          )}
        </section>
      </div>
    </PageTransition>
  );
}
