import { getSteamSignIn, hasPassword, listBlockedUsers } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { SignOutButton } from "@/components/layout/sign-out-button";
import { Avatar } from "@/components/profile/avatar";
import { ChangeEmailForm } from "@/components/profile/change-email-form";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { DeleteAccountForm } from "@/components/profile/delete-account-form";
import { SetPassword } from "@/components/profile/set-password";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { buttonClass, SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { emailAvailable } from "@/lib/email";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getPendingVerification, getViewerEmail, requireViewer } from "@/lib/session";
import { socialAvailable } from "@/lib/social-availability";
import {
  changeEmailAction,
  changePasswordAction,
  deleteAccountAction,
  sendResetLinkAction,
  unblockAction,
} from "../../actions";

export const metadata: Metadata = {
  title: `${t("settings.tabs.account")} · ${t("settings.title")}`,
};

/** How the player signs in, whom they blocked, and what memcard keeps about them. */
export default async function AccountSettingsPage() {
  const viewer = await requireViewer("/settings/account");
  const social = socialAvailable();
  const [email, pending, needsPassword, steam, blocked] = await Promise.all([
    getViewerEmail(),
    getPendingVerification(),
    hasPassword(getDb(), viewer.id),
    getSteamSignIn(getDb(), viewer.id),
    social ? listBlockedUsers(getDb(), viewer.id) : Promise.resolve([]),
  ]);
  return (
    <PageTransition>
      <div className="space-y-12">
        {/* Without a password there's only the sign-out button, which wide screens have in the header. */}
        <section
          id="sign-in"
          className={`space-y-4 ${needsPassword || steam === "only" ? "" : "lg:hidden"}`}
        >
          <SectionTitle>{t("account.signInTitle")}</SectionTitle>
          {/* Without a password, only an address that was typed and not proven yet can be wrong. */}
          {email && emailAvailable() && (needsPassword || (steam === "only" && pending)) ? (
            <ChangeEmailForm
              current={email}
              open={Boolean(pending)}
              needsPassword={needsPassword}
              action={changeEmailAction}
            />
          ) : null}
          {needsPassword ? <ChangePasswordForm action={changePasswordAction} /> : null}
          {steam === "only" && email && emailAvailable() ? (
            <SetPassword email={email} sendLink={sendResetLinkAction} />
          ) : null}
          <div className="space-y-2 lg:hidden">
            <p className="text-sm text-ink-muted">{t("settings.signOutHint")}</p>
            <SignOutButton className={buttonClass("secondary")} />
          </div>
        </section>
        {social ? (
          <section id="blocked" className="space-y-4">
            <SectionTitle>{t("safety.blockedTitle")}</SectionTitle>
            <p className="text-sm text-ink-muted">{t("safety.blockedHint")}</p>
            {blocked.length === 0 ? (
              <p className="text-sm text-ink-muted">{t("safety.blockedEmpty")}</p>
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
                    <ActionForm action={unblockAction.bind(null, person.id)}>
                      <button
                        type="submit"
                        className={buttonClass("secondary", "px-3 py-1.5")}
                        aria-label={t("safety.unblockName", { name: person.name })}
                      >
                        {t("safety.unblock")}
                      </button>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
        <section id="data" className="space-y-4">
          <SectionTitle>{t("account.dataTitle")}</SectionTitle>
          <p className="text-sm text-ink-muted">{t("account.exportHint")}</p>
          {/* A plain link: the file is built on request, never prefetched. */}
          <a href="/settings/export" download className={buttonClass("secondary")}>
            {t("account.export")}
          </a>
          <DeleteAccountForm
            action={deleteAccountAction}
            handle={viewer.handle}
            needsPassword={needsPassword}
            canResetPassword={emailAvailable()}
            sendResetLink={sendResetLinkAction}
          />
        </section>
      </div>
    </PageTransition>
  );
}
