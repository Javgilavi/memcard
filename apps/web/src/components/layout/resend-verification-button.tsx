"use client";

import { useTransition } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

export function ResendVerificationButton({
  resend,
}: {
  resend: () => Promise<{ ok: boolean; message: string }>;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await resend();
          toast(result.message, result.ok ? undefined : "error");
        })
      }
      className={buttonClass("secondary", "shrink-0 px-3 py-1.5")}
    >
      {pending ? t("auth.working") : t("verify.resend")}
    </button>
  );
}
