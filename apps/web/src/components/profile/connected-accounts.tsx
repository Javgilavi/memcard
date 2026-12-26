"use client";

import type { ConnectedAccountView } from "@memcard/core"; // type-only: erased at build
import { type ReactNode, useEffect, useId, useState } from "react";
import type { FormState } from "@/lib/actions";
import { formatRelative } from "@/lib/format";
import { t, tn } from "@/lib/i18n";
import Link from "../ui/link";
import { PasswordInput } from "../ui/password-input";
import { buttonClass, Input, Select } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useToast } from "../ui/toast";
import { useForm } from "../ui/use-form";
import { useSend } from "../ui/use-send";
import { SteamWishlist } from "./steam-wishlist";
import { TimeZoneSync } from "./time-zone-sync";

type Provider = "steam" | "riot";

interface Actions {
  sync: (provider: Provider) => Promise<FormState>;
  disconnect: (provider: Provider, removeImported: boolean) => Promise<FormState>;
  rememberTimeZone: (timeZone: string) => Promise<void>;
  saveSteamKey: (state: FormState, data: FormData) => Promise<FormState>;
  removeSteamKey: () => Promise<FormState>;
  connectRiot: (state: FormState, data: FormData) => Promise<FormState>;
  bringWishlist: () => Promise<FormState>;
  stopWishlist: () => Promise<FormState>;
}

function Card({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 border border-line bg-surface/80 p-4">
      <header className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold">{title}</h3>
        {badge}
      </header>
      {children}
    </section>
  );
}

function StatusBadge({ account }: { account: ConnectedAccountView }) {
  const tone =
    account.status === "ok"
      ? "bg-teal text-on-signal"
      : account.status === "private"
        ? "bg-amber text-[#1b1a17]"
        : "bg-signal text-on-signal";
  return (
    <span className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${tone}`}>
      {t(`connections.status.${account.status}`)}
    </span>
  );
}

function useResultToast(state: FormState) {
  const toast = useToast();
  useEffect(() => {
    if (state?.message) toast(state.message, state.ok ? "success" : "error");
  }, [state, toast]);
}

/** Linked account summary with "Sync now" and "Disconnect". */
function Linked({
  account,
  provider,
  actions,
}: {
  account: ConnectedAccountView;
  provider: Provider;
  actions: Actions;
}) {
  const toast = useToast();
  const [pending, send] = useSend();
  const [leaving, setLeaving] = useState(false);
  const run = (fn: () => Promise<FormState>) =>
    send(async () => {
      const result = await fn();
      if (result?.ok && result.message) toast(result.message);
      return result;
    });
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        {account.avatarUrl ? (
          // biome-ignore lint/performance/noImgElement: small remote avatar from the provider
          <img
            src={account.avatarUrl}
            alt=""
            width={28}
            height={28}
            className="notch-sm rounded-[3px]"
          />
        ) : null}
        <strong>{account.displayName}</strong>
        <span className="text-ink-muted">
          {account.lastSyncedAt
            ? t("connections.lastSynced", { when: formatRelative(new Date(account.lastSyncedAt)) })
            : t("connections.firstSync")}
        </span>
      </p>
      {account.status !== "ok" && account.lastError ? (
        <p className="text-sm text-signal-text">{account.lastError}</p>
      ) : null}
      {account.status === "private" ? (
        <p className="text-sm text-ink-muted">{t("connections.privateHelp")}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => actions.sync(provider))}
          className={buttonClass("secondary", "px-3 py-1.5")}
        >
          {pending ? t("connections.syncing") : t("connections.syncNow")}
        </button>
        <button
          type="button"
          disabled={pending}
          aria-expanded={leaving}
          onClick={() => setLeaving(!leaving)}
          className={buttonClass("danger", "px-3 py-1.5")}
        >
          {t("connections.disconnect")}
        </button>
      </div>
      {leaving ? (
        <div className="reveal space-y-2 border-l-2 border-signal pl-3 text-sm">
          <p>{t("connections.disconnectAsk")}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => actions.disconnect(provider, false))}
              className={buttonClass("secondary", "px-3 py-1.5")}
            >
              {t("connections.disconnectKeep")}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => actions.disconnect(provider, true))}
              className={buttonClass("danger", "px-3 py-1.5")}
            >
              {t("connections.disconnectRemove")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SteamKeyForm({ account, actions }: { account: ConnectedAccountView; actions: Actions }) {
  const { form, state } = useForm(actions.saveSteamKey);
  const [, send] = useSend();
  const keyId = useId();
  const toast = useToast();
  useResultToast(state);
  return (
    <details className="text-sm" open={account.status === "private"}>
      <summary className="cursor-pointer font-semibold">{t("connections.ownKeyTitle")}</summary>
      <p className="mt-2 text-ink-muted">
        {t("connections.ownKeyHelp")}{" "}
        <a
          href="https://steamcommunity.com/dev/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="text-signal-text underline"
        >
          steamcommunity.com/dev/apikey
        </a>
      </p>
      <form {...form} className="mt-2 flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1">
          <label htmlFor={keyId} className="sr-only">
            {t("connections.ownKeyLabel")}
          </label>
          <PasswordInput
            id={keyId}
            name="apiKey"
            autoComplete="off"
            placeholder={t("connections.ownKeyLabel")}
            required
          />
        </div>
        <SubmitButton variant="secondary">{t("connections.ownKeySave")}</SubmitButton>
        {account.hasApiKey ? (
          <button
            type="button"
            className="text-ink-muted underline"
            onClick={() =>
              send(async () => {
                const result = await actions.removeSteamKey();
                if (result?.ok && result.message) toast(result.message);
                return result;
              })
            }
          >
            {t("connections.ownKeyRemove")}
          </button>
        ) : null}
      </form>
    </details>
  );
}

function RiotConnectForm({ actions }: { actions: Actions }) {
  const { form, state } = useForm((previous: FormState, data) => {
    // The first sync sorts matches into the player's own days.
    data.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
    return actions.connectRiot(previous, data);
  });
  const id = useId();
  useResultToast(state);
  return (
    <form {...form} className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <label htmlFor={`${id}-riot`} className="text-sm font-semibold">
          {t("connections.riotId")}
        </label>
        <Input id={`${id}-riot`} name="riotId" placeholder="Name#TAG" required />
      </div>
      <div>
        <label htmlFor={`${id}-region`} className="text-sm font-semibold">
          {t("connections.region")}
        </label>
        <Select id={`${id}-region`} name="region" defaultValue="europe">
          <option value="americas">{t("connections.regions.americas")}</option>
          <option value="europe">{t("connections.regions.europe")}</option>
          <option value="asia">{t("connections.regions.asia")}</option>
          <option value="sea">{t("connections.regions.sea")}</option>
        </Select>
      </div>
      <SubmitButton pendingLabel={t("connections.connecting")}>
        {t("connections.connect")}
      </SubmitButton>
    </form>
  );
}

export function ConnectedAccounts({
  accounts,
  available,
  steamResult,
  toRate,
  actions,
}: {
  accounts: ConnectedAccountView[];
  available: { steamSiteKey: boolean; riot: boolean };
  steamResult: string | null;
  /** Games the player has played and not rated: most of a library that has just arrived. */
  toRate: number;
  actions: Actions;
}) {
  const toast = useToast();
  useEffect(() => {
    if (steamResult) {
      const ok = steamResult === "connected";
      toast(
        t(`connections.steamResult.${steamResult as "connected"}`) || steamResult,
        ok ? "success" : "error",
      );
    }
  }, [steamResult, toast]);
  const steam = accounts.find((a) => a.provider === "steam");
  const riot = accounts.find((a) => a.provider === "riot");
  // Steam's sign-in page can take a moment on a phone: say something's happening.
  // Coming back with the browser's Back button restores the page as it was, so reset.
  const [openingSteam, setOpeningSteam] = useState(false);
  useEffect(() => {
    const reset = () => setOpeningSteam(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">{t("connections.intro")}</p>
      {accounts[0] ? (
        <TimeZoneSync known={accounts.map((a) => a.timeZone)} remember={actions.rememberTimeZone} />
      ) : null}

      <Card title="Steam" badge={steam ? <StatusBadge account={steam} /> : null}>
        {steam ? (
          <>
            <Linked account={steam} provider="steam" actions={actions} />
            {steam.status === "ok" ? (
              <p className="text-sm text-ink-muted">{t("connections.steamSessions")}</p>
            ) : null}
            {toRate > 0 ? (
              <p className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-signal pl-3 text-sm font-semibold">
                {tn("rate.nudge", toRate)}
                <Link href="/rate" className={buttonClass("primary", "px-3 py-1.5")}>
                  {tn("rate.nudgeAction", toRate)}
                </Link>
              </p>
            ) : null}
            {steam.wishlist || steam.status === "ok" ? (
              <SteamWishlist
                on={steam.wishlist}
                act={steam.wishlist ? actions.stopWishlist : actions.bringWishlist}
              />
            ) : null}
            <p className="text-sm">
              <Link
                href="/people#steam-friends"
                className="font-semibold text-signal-text hover:underline"
              >
                {t(steam.findable ? "connections.steamFindable" : "connections.steamFriends")}
              </Link>
            </p>
            <SteamKeyForm account={steam} actions={actions} />
          </>
        ) : (
          <>
            <p className="text-sm text-ink-muted">{t("connections.steamHelp")}</p>
            <a
              href="/api/connect/steam/start"
              onClick={() => setOpeningSteam(true)}
              aria-busy={openingSteam}
              className={buttonClass("primary")}
            >
              {openingSteam ? t("connections.steamOpening") : t("connections.steamConnect")}
            </a>
            {!available.steamSiteKey ? (
              <p className="text-xs text-ink-muted">{t("connections.steamNoSiteKey")}</p>
            ) : null}
          </>
        )}
      </Card>

      {riot || available.riot ? (
        <Card title="League of Legends" badge={riot ? <StatusBadge account={riot} /> : null}>
          {riot ? (
            <Linked account={riot} provider="riot" actions={actions} />
          ) : (
            <>
              <p className="text-sm text-ink-muted">{t("connections.riotHelp")}</p>
              <RiotConnectForm actions={actions} />
            </>
          )}
        </Card>
      ) : null}

      {/* What can't be connected takes a line, with the reasons for whoever asks. */}
      <details className="text-sm">
        <summary className="cursor-pointer py-0.5 font-semibold text-ink-muted hover:text-ink">
          {t("connections.notYet", {
            names: [...(riot || available.riot ? [] : ["League of Legends"]), "Epic Games"].join(
              ", ",
            ),
          })}
        </summary>
        <div className="mt-2 space-y-2 text-ink-muted">
          {riot || available.riot ? null : <p>{t("connections.riotUnavailable")}</p>}
          <p>{t("connections.epicHelp")}</p>
        </div>
      </details>
    </div>
  );
}
