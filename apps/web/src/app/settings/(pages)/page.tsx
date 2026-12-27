import { getProfileByHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { OldSettingsAddress } from "@/components/profile/old-settings-address";
import { ProfileForm } from "@/components/profile/profile-form";
import { Showcase } from "@/components/profile/showcase";
import { SlotsForm } from "@/components/profile/slots-form";
import { SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { siteOrigin } from "@/lib/site";
import {
  chooseAvatarAction,
  setSlotsAction,
  updateProfileAction,
  uploadAvatarAction,
} from "../actions";

export const metadata: Metadata = { title: t("settings.title") };

/** What everyone sees on the player's profile. */
export default async function ProfileSettingsPage() {
  const viewer = await requireViewer("/settings");
  const profile = await getProfileByHandle(getDb(), viewer.handle);
  if (!profile) notFound();
  return (
    <PageTransition>
      <div className="space-y-12">
        <OldSettingsAddress />
        <section id="avatar">
          <SectionTitle>{t("settings.avatar")}</SectionTitle>
          <AvatarPicker
            user={{ name: profile.name, image: profile.image }}
            choosePreset={chooseAvatarAction}
            upload={uploadAvatarAction}
          />
        </section>
        <section id="profile">
          <SectionTitle>{t("settings.profile")}</SectionTitle>
          <ProfileForm
            action={updateProfileAction}
            initial={{ name: profile.name, handle: profile.handle, bio: profile.bio }}
          />
        </section>
        <section id="slots">
          <SectionTitle>{t("settings.slots")}</SectionTitle>
          <p className="mb-4 text-sm text-ink-muted">{t("settings.slotsHint")}</p>
          <SlotsForm
            action={setSlotsAction}
            initial={[1, 2, 3, 4].map(
              (position) => profile.slots.find((s) => s.position === position) ?? null,
            )}
          />
        </section>
        <section id="elsewhere">
          <SectionTitle>{t("showcase.title")}</SectionTitle>
          <Showcase handle={profile.handle} origin={siteOrigin()} />
        </section>
      </div>
    </PageTransition>
  );
}
