"use client";

import { t } from "@/lib/i18n";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";
import { useSend } from "../ui/use-send";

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
  const [pending, send] = useSend();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("save.playedWith.takeOffConfirm", { name }))) return;
        send(async () => {
          const result = await takeOff();
          if (result.ok) toast(t("save.playedWith.takenOff"));
          return result;
        });
      }}
      className={buttonClass("ghost")}
    >
      {label}
    </button>
  );
}
