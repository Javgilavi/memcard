import { getProfileByHandle, hasPassword, listConnectedAccounts } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { ConnectedAccounts } from "@/components/profile/connected-accounts";
import { DeleteAccountForm } from "@/components/profile/delete-account-form";
import { ProfileForm } from "@/components/profile/profile-form";
import { SlotsForm } from "@/components/profile/slots-form";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { emailAvailable } from "@/lib/email";
import { t } from "@/lib/i18n";
import { integrationsAvailable } from "@/lib/integrations";
import { requireViewer } from "@/lib/session";
import {
  chooseAvatarAction,
  deleteAccountAction,
  sendResetLinkAction,
  setSlotsAction,
  updateProfileAction,
  uploadAvatarAction,
} from "./actions";
import {
  connectRiotAction,
  disconnectAccountAction,
  removeSteamKeyAction,
  saveSteamKeyAction,
  syncAccountAction,
} from "./connections-actions";

export const metadata: Metadata = { title: t("settings.title") };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ steam?: string }>;
}) {
  const viewer = await requireViewer("/settings");
  const [profile, accounts, needsPassword, { steam }] = await Promise.all([
    getProfileByHandle(getDb(), viewer.handle),
    listConnectedAccounts(getDb(), viewer.id),
    hasPassword(getDb(), viewer.id),
    searchParams,
  ]);
  if (!profile) notFound();

  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-12">
        <h1 className="text-4xl font-bold">{t("settings.title")}</h1>
        <section>
          <SectionTitle>{t("settings.avatar")}</SectionTitle>
          <AvatarPicker
            user={{ name: profile.name, image: profile.image }}
            choosePreset={chooseAvatarAction}
            upload={uploadAvatarAction}
          />
        </section>
        <section>
          <SectionTitle>{t("settings.profile")}</SectionTitle>
          <ProfileForm
            action={updateProfileAction}
            initial={{ name: profile.name, handle: profile.handle, bio: profile.bio }}
          />
        </section>
        <section id="connections" className="scroll-mt-24">
          <SectionTitle>{t("connections.title")}</SectionTitle>
          <ConnectedAccounts
            accounts={accounts}
            available={integrationsAvailable()}
            steamResult={steam ?? null}
            actions={{
              sync: syncAccountAction,
              disconnect: disconnectAccountAction,
              saveSteamKey: saveSteamKeyAction,
              removeSteamKey: removeSteamKeyAction,
              connectRiot: connectRiotAction,
            }}
          />
        </section>
        <section id="slots" className="scroll-mt-24">
          <SectionTitle>{t("settings.slots")}</SectionTitle>
          <p className="mb-4 text-sm text-ink-muted">{t("settings.slotsHint")}</p>
          <SlotsForm
            action={setSlotsAction}
            initial={[1, 2, 3, 4].map(
              (position) => profile.slots.find((s) => s.position === position) ?? null,
            )}
          />
        </section>
        <section id="import" className="scroll-mt-24 space-y-4">
          <SectionTitle>{t("import.title")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("import.settingsHint")}</p>
          <Link href="/settings/import" className={buttonClass("secondary")}>
            {t("import.open")}
          </Link>
        </section>
        <section id="data" className="scroll-mt-24 space-y-4">
          <SectionTitle>{t("account.title")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("account.exportHint")}</p>
          {/* A plain link: the file is built on request, never prefetched. */}
          <a href="/settings/export" download className={buttonClass("secondary")}>
            {t("account.export")}
          </a>
          <DeleteAccountForm
            action={deleteAccountAction}
            handle={profile.handle}
            needsPassword={needsPassword}
            canResetPassword={emailAvailable()}
            sendResetLink={sendResetLinkAction}
          />
        </section>
      </div>
    </PageTransition>
  );
}
