import {
  getDigestPreference,
  getProfileByHandle,
  getSaleAlerts,
  hasPassword,
  listBlockedUsers,
  listConnectedAccounts,
  listConnectedApps,
} from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SignOutButton } from "@/components/layout/sign-out-button";
import { Avatar } from "@/components/profile/avatar";
import { AvatarPicker } from "@/components/profile/avatar-picker";
import { ChangeEmailForm } from "@/components/profile/change-email-form";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { ConnectedAccounts } from "@/components/profile/connected-accounts";
import { DeleteAccountForm } from "@/components/profile/delete-account-form";
import { ProfileForm } from "@/components/profile/profile-form";
import { PushSettings } from "@/components/profile/push-settings";
import { SettingsNav, type SettingsNavGroup } from "@/components/profile/settings-nav";
import { SlotsForm } from "@/components/profile/slots-form";
import { SaleSettings } from "@/components/sales/sale-settings";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { WhatsNewLink } from "@/components/updates/whats-new-link";
import { latestChangelogId } from "@/content/updates";
import { countryOptions, guessCountry } from "@/lib/countries";
import { digestAvailable } from "@/lib/digest";
import { emailAvailable } from "@/lib/email";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { integrationsAvailable } from "@/lib/integrations";
import { pushSettings } from "@/lib/push";
import { salesAvailable } from "@/lib/sales";
import { firstValues } from "@/lib/search-params";
import { getPendingVerification, getViewerEmail, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import { countViewerToRate } from "@/lib/to-rate";
import {
  changeEmailAction,
  changePasswordAction,
  chooseAvatarAction,
  deleteAccountAction,
  sendResetLinkAction,
  setSlotsAction,
  setWeeklyEmailAction,
  unblockAction,
  updateProfileAction,
  uploadAvatarAction,
} from "./actions";
import { disconnectAssistantAction } from "./assistant-actions";
import {
  bringWishlistAction,
  connectRiotAction,
  disconnectAccountAction,
  rememberTimeZoneAction,
  removeSteamKeyAction,
  saveSteamKeyAction,
  stopWishlistAction,
  syncAccountAction,
} from "./connections-actions";
import { turnOffPushAction, turnOnPushAction } from "./push-actions";
import { turnOffSalesAction, turnOnSalesAction } from "./sales-actions";

import "./settings.css";

export const metadata: Metadata = { title: t("settings.title") };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ steam?: string }>;
}) {
  const viewer = await requireViewer("/settings");
  const social = socialAvailable();
  const digest = digestAvailable();
  const [email, pending] = await Promise.all([getViewerEmail(), getPendingVerification()]);
  const [
    profile,
    accounts,
    needsPassword,
    blocked,
    weeklyEmail,
    push,
    assistants,
    toRate,
    sales,
    { steam },
  ] = await Promise.all([
    getProfileByHandle(getDb(), viewer.handle),
    listConnectedAccounts(getDb(), viewer.id),
    hasPassword(getDb(), viewer.id),
    social ? listBlockedUsers(getDb(), viewer.id) : Promise.resolve([]),
    digest ? getDigestPreference(getDb(), viewer.id) : Promise.resolve(false),
    pushSettings(viewer.id),
    listConnectedApps(getDb(), viewer.id),
    countViewerToRate(viewer.id),
    salesAvailable() ? getSaleAlerts(getDb(), viewer.id) : Promise.resolve(null),
    searchParams.then(firstValues),
  ]);
  if (!profile) notFound();
  const navGroups: SettingsNavGroup[] = [
    {
      label: t("settings.groupProfile"),
      items: [
        { id: "avatar", label: t("settings.avatar") },
        { id: "profile", label: t("settings.profile") },
        { id: "slots", label: t("settings.slots") },
      ],
    },
    {
      label: t("settings.groupConnections"),
      items: [
        { id: "connections", label: t("connections.title") },
        { id: "import", label: t("import.title") },
        { id: "assistants", label: t("settings.assistantsTitle") },
      ],
    },
    {
      label: t("settings.groupUpdates"),
      items: [
        ...(push ? [{ id: "notifications", label: t("push.title") }] : []),
        ...(salesAvailable() ? [{ id: "sales", label: t("sales.title") }] : []),
        ...(digest ? [{ id: "email", label: t("digest.settingsTitle") }] : []),
        { id: "whats-new", label: t("updates.settingsTitle") },
      ],
    },
    {
      label: t("settings.groupAccount"),
      items: [
        ...(social ? [{ id: "blocked", label: t("safety.blockedTitle") }] : []),
        { id: "data", label: t("account.title") },
      ],
    },
  ];

  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-4xl font-bold">{t("settings.title")}</h1>
          <Link
            href={`/u/${profile.handle}`}
            className="text-sm font-semibold text-signal-text hover:underline"
          >
            {t("settings.viewProfile")} →
          </Link>
        </header>
        <div className="mt-6 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12">
          <SettingsNav groups={navGroups} />
          <div className="mt-6 max-w-2xl min-w-0 space-y-12 lg:mt-0">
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
            <section id="connections">
              <SectionTitle>{t("connections.title")}</SectionTitle>
              <ConnectedAccounts
                accounts={accounts}
                available={integrationsAvailable()}
                steamResult={steam ?? null}
                toRate={toRate}
                actions={{
                  sync: syncAccountAction,
                  disconnect: disconnectAccountAction,
                  rememberTimeZone: rememberTimeZoneAction,
                  saveSteamKey: saveSteamKeyAction,
                  removeSteamKey: removeSteamKeyAction,
                  connectRiot: connectRiotAction,
                  bringWishlist: bringWishlistAction,
                  stopWishlist: stopWishlistAction,
                }}
              />
            </section>
            <section id="import" className="space-y-4">
              <SectionTitle>{t("import.title")}</SectionTitle>
              <p className="text-sm text-ink-muted">{t("import.settingsHint")}</p>
              <Link href="/settings/import" className={buttonClass("secondary")}>
                {t("import.open")}
              </Link>
            </section>
            <section id="assistants" className="space-y-4">
              <SectionTitle>{t("settings.assistantsTitle")}</SectionTitle>
              <p className="text-sm text-ink-muted">{t("settings.assistantsHint")}</p>
              {assistants.length === 0 ? (
                <p className="text-ink-muted">{t("settings.assistantsEmpty")}</p>
              ) : (
                <ul className="divide-y divide-line border border-line bg-surface">
                  {assistants.map((app) => {
                    const name = app.name?.trim() || t("connect.unnamed");
                    return (
                      <li key={app.clientId} className="flex items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold break-words">{name}</p>
                          <p className="font-mono text-xs text-ink-muted">
                            {[
                              app.scopes.includes("diary:write")
                                ? t("settings.assistantsCanWrite")
                                : t("settings.assistantsReadOnly"),
                              app.connectedAt
                                ? t("settings.assistantsSince", {
                                    date: formatDate(app.connectedAt, "short"),
                                  })
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </div>
                        <form action={disconnectAssistantAction.bind(null, app.clientId)}>
                          <button
                            type="submit"
                            className={buttonClass("secondary", "px-3 py-1.5")}
                            aria-label={t("settings.assistantsDisconnectName", { name })}
                          >
                            {t("settings.assistantsDisconnect")}
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            {push ? (
              <section id="notifications" className="space-y-4">
                <SectionTitle>{t("push.title")}</SectionTitle>
                <p className="text-sm text-ink-muted">{t("push.hint")}</p>
                <PushSettings {...push} turnOn={turnOnPushAction} turnOff={turnOffPushAction} />
              </section>
            ) : null}
            {salesAvailable() ? (
              <section id="sales" className="space-y-4">
                <SectionTitle>{t("sales.title")}</SectionTitle>
                <p className="text-sm text-ink-muted">{t("sales.hint")}</p>
                <SaleSettings
                  country={sales?.country}
                  suggested={guessCountry(await headers())}
                  countries={countryOptions()}
                  turnOn={turnOnSalesAction}
                  turnOff={turnOffSalesAction}
                />
              </section>
            ) : null}
            {digest ? (
              <section id="email" className="space-y-4">
                <SectionTitle>{t("digest.settingsTitle")}</SectionTitle>
                <p className="text-sm text-ink-muted">{t("digest.settingsHint")}</p>
                {emailAvailable() ? (
                  <form
                    action={setWeeklyEmailAction.bind(null, !weeklyEmail)}
                    className="flex flex-wrap items-center gap-3"
                  >
                    <p role="status" className="font-semibold">
                      {weeklyEmail ? t("digest.on") : t("digest.off")}
                    </p>
                    <button
                      type="submit"
                      className={buttonClass(weeklyEmail ? "secondary" : "primary")}
                    >
                      {weeklyEmail ? t("digest.turnOff") : t("digest.turnOn")}
                    </button>
                  </form>
                ) : (
                  <p className="text-ink-muted">{t("digest.unavailable")}</p>
                )}
              </section>
            ) : null}
            <section id="whats-new" className="space-y-4">
              <SectionTitle>{t("updates.settingsTitle")}</SectionTitle>
              <p className="text-sm text-ink-muted">{t("updates.settingsHint")}</p>
              <div className="flex flex-wrap gap-3">
                <WhatsNewLink
                  latestId={latestChangelogId()}
                  signedIn
                  className={buttonClass("secondary")}
                  newLabel={t("updates.newHint")}
                >
                  {t("updates.changelog")}
                </WhatsNewLink>
                <Link href="/roadmap" className={buttonClass("secondary")}>
                  {t("updates.roadmap")}
                </Link>
              </div>
            </section>
            {social ? (
              <section id="blocked" className="space-y-4">
                <SectionTitle>{t("safety.blockedTitle")}</SectionTitle>
                <p className="text-sm text-ink-muted">{t("safety.blockedHint")}</p>
                {blocked.length === 0 ? (
                  <p className="text-ink-muted">{t("safety.blockedEmpty")}</p>
                ) : (
                  <ul className="divide-y divide-line border border-line bg-surface">
                    {blocked.map((person) => (
                      <li key={person.id} className="flex items-center gap-3 px-4 py-3">
                        <Avatar user={person} size={32} />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/u/${encodeURIComponent(person.handle)}`}
                            className="font-semibold break-words hover:text-signal-text"
                          >
                            {person.name}
                          </Link>
                          <p className="font-mono text-xs text-ink-muted">
                            {`@${person.handle} · ${t("safety.blockedSince", { date: formatDate(person.since, "short") })}`}
                          </p>
                        </div>
                        <form action={unblockAction.bind(null, person.id)}>
                          <button
                            type="submit"
                            className={buttonClass("secondary", "px-3 py-1.5")}
                            aria-label={t("safety.unblockName", { name: person.name })}
                          >
                            {t("safety.unblock")}
                          </button>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}
            <section id="data" className="space-y-4">
              <SectionTitle>{t("account.title")}</SectionTitle>
              <p className="text-sm text-ink-muted">{t("account.exportHint")}</p>
              {/* A plain link: the file is built on request, never prefetched. */}
              <a href="/settings/export" download className={buttonClass("secondary")}>
                {t("account.export")}
              </a>
              {needsPassword && email && emailAvailable() ? (
                <ChangeEmailForm
                  current={email}
                  open={Boolean(pending)}
                  action={changeEmailAction}
                />
              ) : null}
              {needsPassword ? <ChangePasswordForm action={changePasswordAction} /> : null}
              {/* Wide screens have it in the header; phones and tablets only here. */}
              <div className="space-y-2 lg:hidden">
                <p className="text-sm text-ink-muted">{t("settings.signOutHint")}</p>
                <SignOutButton className={buttonClass("secondary")} />
              </div>
              <DeleteAccountForm
                action={deleteAccountAction}
                handle={profile.handle}
                needsPassword={needsPassword}
                canResetPassword={emailAvailable()}
                sendResetLink={sendResetLinkAction}
              />
            </section>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
