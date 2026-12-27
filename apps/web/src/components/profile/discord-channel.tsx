"use client";

import type { DiscordChannel as Channel } from "@memcard/core"; // type-only: erased at build
import { useEffect, useId } from "react";
import type { FormState } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { buttonClass, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";
import { useForm } from "../ui/use-form";
import { useSend } from "../ui/use-send";

/** Where what the player finishes and reviews gets posted: connect a channel, or stop. */
export function DiscordChannel({
  channel,
  connect,
  disconnect,
}: {
  channel: Channel | null;
  connect: (state: FormState, data: FormData) => Promise<FormState>;
  disconnect: () => Promise<FormState>;
}) {
  const toast = useToast();
  const id = useId();
  const { form, state } = useForm(connect);
  const [pending, send] = useSend();
  useEffect(() => {
    if (state?.message) toast(state.message, state.ok ? "success" : "error");
  }, [state, toast]);

  return (
    <>
      <p className="text-sm text-ink-muted">
        {t("discord.lead")} {t("discord.only")}
      </p>
      {channel ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-line bg-surface/80 px-4 py-3">
          <p className="min-w-52 flex-1 text-sm break-words">
            {t(channel.goneAt ? "discord.gone" : "discord.on", {
              name: channel.name,
              date: formatDate(channel.since, "short"),
            })}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              send(async () => {
                const result = await disconnect();
                if (result?.ok && result.message) toast(result.message);
                return result;
              })
            }
            className={buttonClass("secondary", "px-3 py-1.5")}
          >
            {t("discord.stop")}
          </button>
        </div>
      ) : null}
      {channel && !channel.goneAt ? null : (
        <>
          <form {...form} className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1">
              <Label htmlFor={id}>{t("discord.address")}</Label>
              <Input
                id={id}
                name="address"
                type="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://discord.com/api/webhooks/…"
                required
              />
            </div>
            <SubmitButton pendingLabel={t("discord.connecting")}>
              {t("discord.connect")}
            </SubmitButton>
          </form>
          <details className="text-sm">
            <summary className="cursor-pointer py-0.5 font-semibold">
              {t("discord.howTitle")}
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-muted">
              <li>{t("discord.howOpen")}</li>
              <li>{t("discord.howCreate")}</li>
              <li>{t("discord.howCopy")}</li>
            </ol>
            <p className="mt-2 text-ink-muted">{t("discord.howSecret")}</p>
          </details>
        </>
      )}
    </>
  );
}
