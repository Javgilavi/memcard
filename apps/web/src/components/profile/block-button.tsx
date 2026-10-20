"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

/** Block or unblock, asking first before a block. The profile re-renders without the follow button. */
export function BlockButton({
  blocked,
  name,
  toggle,
}: {
  blocked: boolean;
  name: string;
  toggle: (block: boolean) => Promise<{ ok: boolean; message?: string }>;
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        const next = !blocked;
        if (next && !window.confirm(t("safety.blockConfirm", { name }))) return;
        startTransition(async () => {
          const result = await toggle(next);
          if (!result.ok) return toast(result.message ?? t("errors.generic"), "error");
          toast(next ? t("safety.blocked", { name }) : t("safety.unblocked", { name }));
          router.refresh();
        });
      }}
      className={buttonClass("secondary", "px-3 py-1.5")}
    >
      {blocked ? t("safety.unblock") : t("safety.block")}
    </button>
  );
}
