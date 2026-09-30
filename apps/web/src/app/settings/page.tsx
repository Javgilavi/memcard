import { getProfileByHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileForm } from "@/components/profile-form";
import { SlotsForm } from "@/components/slots-form";
import { SectionTitle } from "@/components/ui";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { setSlotsAction, updateProfileAction } from "./actions";

export const metadata: Metadata = { title: t("settings.title") };

export default async function SettingsPage() {
  const viewer = await requireViewer("/settings");
  const profile = await getProfileByHandle(getDb(), viewer.handle);
  if (!profile) notFound();

  return (
    <div className="mx-auto max-w-2xl space-y-12">
      <h1 className="text-4xl font-bold">{t("settings.title")}</h1>
      <section>
        <SectionTitle>{t("settings.profile")}</SectionTitle>
        <ProfileForm
          action={updateProfileAction}
          initial={{ name: profile.name, handle: profile.handle, bio: profile.bio }}
        />
      </section>
      <section>
        <SectionTitle>{t("settings.slots")}</SectionTitle>
        <p className="mb-4 text-sm text-ink-muted">{t("settings.slotsHint")}</p>
        <SlotsForm
          action={setSlotsAction}
          initial={[1, 2, 3, 4].map(
            (position) => profile.slots.find((s) => s.position === position) ?? null,
          )}
        />
      </section>
    </div>
  );
}
