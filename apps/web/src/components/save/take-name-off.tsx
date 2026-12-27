"use client";

import { useTransition } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

/** Takes the reader's name off someone else's save, asking first: it can't go back on it. */
export function TakeNameOff({
  name,
  label,
  takeOff,
}: {
  /** Whose save it is. */
  name: string;
  label: string;
  takeOff: () => Promise<{ ok: boolean; message?: string }>;
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("save.playedWith.takeOffConfirm", { name }))) return;
        startTransition(async () => {
          const result = await takeOff();
          if (result.ok) toast(t("save.playedWith.takenOff"));
          else toast(result.message ?? t("errors.generic"), "error");
        });
      }}
      className={buttonClass("ghost")}
    >
      {label}
    </button>
  );
}
