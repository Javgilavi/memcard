import "server-only";
import { emailConfigFromEnv, sendEmail } from "@memcard/integrations";
import { t } from "./i18n";

/** How the site sends email (see .env.example), or null when it can't: resets are then hidden. */
export const emailConfig = emailConfigFromEnv();

export const emailAvailable = () => emailConfig !== null;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The password-reset email: plain text plus a small HTML version in the brand's colours. */
export async function sendPasswordResetEmail(user: { email: string }, url: string) {
  if (!emailConfig) throw new Error("No email provider is configured");
  // No account name in the email: accounts aren't verified, so a name could be anyone's text.
  const greeting = t("auth.resetEmailGreeting");
  const lines = [t("auth.resetEmailIntro"), t("auth.resetEmailExpiry")];
  await sendEmail(emailConfig, {
    to: user.email,
    subject: t("auth.resetEmailSubject"),
    text: [greeting, "", lines[0], "", url, "", lines[1]].join("\n"),
    html: `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f4efe6;color:#1b1a17;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif">
<div style="max-width:28rem;margin:0 auto">
<p style="margin:0 0 24px;font-weight:700;font-size:22px;letter-spacing:-0.5px"><span style="color:#cf3c22">&#9632;</span> memcard</p>
<p>${escapeHtml(greeting)}</p>
<p>${escapeHtml(lines[0] as string)}</p>
<p style="margin:28px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#cf3c22;color:#fffbf4;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:4px">${escapeHtml(t("auth.resetEmailButton"))}</a></p>
<p style="color:#6b665d;font-size:14px">${escapeHtml(lines[1] as string)}</p>
<p style="color:#6b665d;font-size:12px;word-break:break-all">${escapeHtml(url)}</p>
</div></body></html>`,
  });
}
