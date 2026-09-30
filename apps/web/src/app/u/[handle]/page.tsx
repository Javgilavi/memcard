import { listDiary } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cover } from "@/components/cover";
import { DiaryList } from "@/components/diary-list";
import { SectionTitle } from "@/components/ui";
import { t } from "@/lib/i18n";
import { loadProfile } from "./load";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await loadProfile((await params).handle);
  return profile ? { title: `${profile.name} (@${profile.handle})` } : {};
}

export default async function ProfilePage({ params }: Props) {
  const profile = await loadProfile((await params).handle);
  if (!profile) notFound();
  const recent = await listDiary(getDb(), profile.id, { limit: 8 });
  const slots = [1, 2, 3, 4].map((position) => profile.slots.find((s) => s.position === position));

  return (
    <div className="space-y-10">
      <section>
        <SectionTitle>{t("profile.slots")}</SectionTitle>
        {profile.slots.length === 0 ? (
          <p className="text-ink-muted">{t("profile.slotsEmpty")}</p>
        ) : (
          <ol className="grid grid-cols-4 gap-3 sm:gap-5">
            {slots.map((slot, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: slots are fixed positions
              <li key={i}>
                {slot ? (
                  <Cover game={slot} size="fill" />
                ) : (
                  <div className="notch aspect-[3/4] border border-dashed border-line" />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section>
        <SectionTitle>{t("profile.recent")}</SectionTitle>
        <DiaryList entries={recent} emptyLabel={t("diary.empty")} />
      </section>
    </div>
  );
}
