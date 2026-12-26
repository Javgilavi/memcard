"use client";

import { forgetWriting } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { signOutAction } from "./sign-out-action";

export function SignOutButton({
  className = "text-ink-muted hover:text-signal-text",
}: {
  className?: string;
}) {
  return (
    <form action={signOutAction} onSubmit={forgetWriting}>
      <button type="submit" className={className}>
        {t("nav.signOut")}
      </button>
    </form>
  );
}
