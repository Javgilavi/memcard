"use client";

import { useState, useSyncExternalStore } from "react";
import { ActionForm } from "@/components/ui/action-form";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/primitives";
import type { FormState } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { whyUnanswered } from "@/lib/unanswered";

interface Props {
  /** The site's key: a browser only takes messages signed with the one it was given. */
  publicKey: string;
  /** This browser's device, if they're on in it. */
  here?: string;
  others: { id: string; name: string; since: Date }[];
  turnOn: (address: { endpoint: string; p256dh: string; auth: string }) => Promise<FormState>;
  turnOff: (id: string) => Promise<void>;
}

/** What this browser lets us do. */
function readBrowser() {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)
    return Notification.permission;
  // iPhones and iPads only have them in sites opened from the Home Screen.
  return "standalone" in navigator && !navigator.standalone ? "homeScreen" : "unsupported";
}
const nothingToWatch = () => () => {};

/** This browser's address for messages from the site. */
async function subscribe(publicKey: string) {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: publicKey };
  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    // It may still have one made for older keys of the site.
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

/** Settings → Notifications: on or off in this browser, and the other places where they're on. */
export function PushSettings({ publicKey, here, others, turnOn, turnOff }: Props) {
  // The server can't know, so it goes by what the player had chosen.
  const browser = useSyncExternalStore(nothingToWatch, readBrowser, () => "granted" as const);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  // The player can take the permission back in the browser itself.
  const on = here !== undefined && browser === "granted";

  /** Runs a change; what it returns is what went wrong, if anything did. */
  const run = async (change: () => Promise<string | undefined>) => {
    setBusy(true);
    setFailure(undefined);
    setFailure(await change());
    setBusy(false);
  };

  const start = () =>
    run(async () => {
      try {
        if ((await Notification.requestPermission()) !== "granted") return undefined;
        const { endpoint = "", keys } = (await subscribe(publicKey)).toJSON();
        const { p256dh = "", auth = "" } = keys ?? {};
        const result = await turnOn({ endpoint, p256dh, auth });
        return result?.ok ? undefined : (result?.message ?? t("push.failed"));
      } catch {
        return t("push.failed");
      }
    });

  const stop = (id: string) =>
    run(async () => {
      try {
        await turnOff(id);
      } catch (error) {
        return whyUnanswered(error);
      }
      // Nothing else is sent there, so it doesn't matter if the browser can't forget it.
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      await subscription?.unsubscribe().catch(() => false);
      return undefined;
    });

  return (
    <div className="space-y-4">
      {browser === "homeScreen" || browser === "unsupported" ? (
        <p>
          {t(`push.${browser}`)}{" "}
          {browser === "homeScreen" ? (
            <Link href="/install" className="font-semibold text-signal-text hover:underline">
              {t("push.homeScreenHow")}
            </Link>
          ) : null}
        </p>
      ) : browser === "denied" ? (
        <p>{t("push.blocked")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="font-semibold">
            {t(on ? "push.on" : "push.off")}
          </p>
          <button
            type="button"
            onClick={() => (on ? stop(here) : start())}
            disabled={busy}
            className={buttonClass(on ? "secondary" : "primary")}
          >
            {on ? t("push.turnOff") : t(busy ? "push.turningOn" : "push.turnOn")}
          </button>
        </div>
      )}
      {failure ? (
        <p role="alert" className="text-sm text-signal-text">
          {failure}
        </p>
      ) : null}
      {others.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t("push.others")}</h3>
          <ul className="divide-y divide-line border border-line bg-surface">
            {others.map(({ id, name, since }) => (
              <li key={id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold break-words">{name}</p>
                  <p className="font-mono text-xs text-ink-muted">
                    {t("push.since", { date: formatDate(since, "short") })}
                  </p>
                </div>
                <ActionForm action={turnOff.bind(null, id)}>
                  <button
                    type="submit"
                    className={buttonClass("secondary", "px-3 py-1.5")}
                    aria-label={t("push.removeName", { name })}
                  >
                    {t("push.remove")}
                  </button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
