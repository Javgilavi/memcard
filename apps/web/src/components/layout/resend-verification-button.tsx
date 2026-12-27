"use client";

import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

export function ResendVerificationButton({
  resend,
}: {
  resend: () => Promise<{ ok: boolean; message: string }>;
}) {
  const toast = useToast();
  const [pending, send] = useSend();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        send(async () => {
          const result = await resend();
          if (result.ok) toast(result.message);
          return result;
        })
      }
      className={buttonClass("secondary", "shrink-0 px-3 py-1.5")}
    >
      {pending ? t("auth.working") : t("verify.resend")}
    </button>
  );
}
