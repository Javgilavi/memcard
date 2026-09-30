"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { t } from "@/lib/i18n";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="text-ink-muted hover:text-signal-text"
      onClick={async () => {
        await authClient.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      {t("nav.signOut")}
    </button>
  );
}
