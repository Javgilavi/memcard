import "server-only";
import type { ModeratorReminder } from "@memcard/core";
import { emailConfigFromEnv, sendEmail } from "@memcard/integrations/email";
import { formatDate } from "./format";
import { t, tn } from "./i18n";
import { absoluteUrl, emailBrandHtml } from "./site";

/** How the site sends email (see .env.example), or null when it can't: resets are then hidden. */
export const emailConfig = emailConfigFromEnv();

export const emailAvailable = () => emailConfig !== null;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface LinkEmail {
  subject: string;
  greeting: string;
  intro: string;
  button: string;
  footnote: string;
}

/** A one-link email: plain text plus a small HTML version in the brand's colours. */
async function sendLinkEmail(to: string, url: string, email: LinkEmail) {
  if (!emailConfig) throw new Error("No email provider is configured");
  await sendEmail(emailConfig, {
    to,
    subject: email.subject,
    text: [email.greeting, "", email.intro, "", url, "", email.footnote].join("\n"),
    html: `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f4efe6;color:#1b1a17;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif">
<div style="max-width:28rem;margin:0 auto">
${emailBrandHtml()}
<p>${escapeHtml(email.greeting)}</p>
<p>${escapeHtml(email.intro)}</p>
<p style="margin:28px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#cf3c22;color:#fffbf4;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:4px">${escapeHtml(email.button)}</a></p>
<p style="color:#6b665d;font-size:14px">${escapeHtml(email.footnote)}</p>
<p style="color:#6b665d;font-size:12px;word-break:break-all">${escapeHtml(url)}</p>
</div></body></html>`,
  });
}

// No account name in these emails: anyone can type any name at sign-up, so it could be anyone's text.

/** The password-reset email. */
export async function sendPasswordResetEmail(user: { email: string }, url: string) {
  await sendLinkEmail(user.email, url, {
    subject: t("auth.resetEmailSubject"),
    greeting: t("auth.resetEmailGreeting"),
    intro: t("auth.resetEmailIntro"),
    button: t("auth.resetEmailButton"),
    footnote: t("auth.resetEmailExpiry"),
  });
}

/** Asks whoever reads a new address to confirm it's theirs. */
export async function sendEmailChangeEmail(change: { email: string; token: string }) {
  await sendLinkEmail(
    change.email,
    absoluteUrl(`/confirm-email/${encodeURIComponent(change.token)}`),
    {
      subject: t("emailChange.emailSubject"),
      greeting: t("verify.emailGreeting"),
      intro: t("emailChange.emailIntro"),
      button: t("emailChange.emailButton"),
      footnote: t("emailChange.emailExpiry"),
    },
  );
}

/** Tells the old address that the account has moved on, in case its owner didn't ask. */
export async function sendEmailChangedNotice(user: { email: string }) {
  await sendLinkEmail(user.email, absoluteUrl("/privacy#contact"), {
    subject: t("emailChange.noticeSubject"),
    greeting: t("verify.emailGreeting"),
    intro: t("emailChange.noticeIntro"),
    button: t("emailChange.noticeButton"),
    footnote: t("emailChange.noticeFootnote"),
  });
}

/** The email that verifies a new account's address. */
export async function sendVerificationEmail(user: { email: string }, url: string) {
  await sendLinkEmail(user.email, url, {
    subject: t("verify.emailSubject"),
    greeting: t("verify.emailGreeting"),
    intro: t("verify.emailIntro"),
    button: t("verify.emailButton"),
    footnote: t("verify.emailExpiry"),
  });
}

/** Tells a moderator that reports or appeals wait for them. */
export async function sendModerationEmail({ email, waiting, oldest }: ModeratorReminder) {
  await sendLinkEmail(email, absoluteUrl("/community/moderation"), {
    subject: tn("moderation.waiting", waiting),
    greeting: t("verify.emailGreeting"),
    intro: tn("moderation.emailIntro", waiting, { date: formatDate(oldest) }),
    button: t("moderation.emailButton"),
    footnote: t("moderation.emailFootnote"),
  });
}
