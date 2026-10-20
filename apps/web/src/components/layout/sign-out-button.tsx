import { t } from "@/lib/i18n";
import { signOutAction } from "./sign-out-action";

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button type="submit" className="text-ink-muted hover:text-signal-text">
        {t("nav.signOut")}
      </button>
    </form>
  );
}
