"use client";

import type { FormState } from "@/lib/actions";
import { t } from "@/lib/i18n";
import Link from "../ui/link";
import { FieldError, Input, Label } from "../ui/primitives";
import { SubmitButton } from "../ui/submit-button";
import { useForm } from "../ui/use-form";
import { Agreement } from "./agreement";

/** The rest of a new account that comes from Steam, which gives a name and no address. */
export function SteamSignUpForm({
  name,
  picture,
  handle,
  action,
}: {
  name: string;
  picture: string | null;
  /** A free one, made from their name. */
  handle: string;
  action: (state: FormState, data: FormData) => Promise<FormState>;
}) {
  const { form, errors, problem } = useForm((previous: FormState, data) => {
    // The first sync sorts what they've played into their own days.
    data.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
    return action(previous, data);
  });
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-4xl font-bold">{t("steamSignIn.title")}</h1>
      <div className="mt-6 mb-6 flex items-center gap-3 border border-line bg-surface p-3">
        {picture ? (
          // biome-ignore lint/performance/noImgElement: a small remote picture from Steam
          <img src={picture} alt="" width={40} height={40} className="notch-sm rounded-[3px]" />
        ) : null}
        <p className="min-w-0 text-sm">
          <strong className="block break-words">{name}</strong>
          <span className="text-ink-muted">{t("steamSignIn.body")}</span>
        </p>
      </div>
      <form {...form} className="space-y-4">
        <div>
          <Label htmlFor="name">{t("auth.name")}</Label>
          <Input
            id="name"
            name="name"
            autoComplete="nickname"
            maxLength={50}
            defaultValue={name}
            required
          />
          <FieldError message={errors.name} />
        </div>
        <div>
          <Label htmlFor="handle">{t("auth.handle")}</Label>
          <Input
            id="handle"
            name="handle"
            autoComplete="username"
            pattern="[a-zA-Z0-9_]{3,20}"
            defaultValue={handle}
            aria-describedby="handle-hint"
            required
          />
          <p id="handle-hint" className="mt-1 text-xs text-ink-muted">
            {t("settings.handleHint")}
          </p>
          <FieldError message={errors.handle} />
        </div>
        <div>
          <Label htmlFor="email">{t("auth.email")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            aria-describedby="email-hint"
            required
          />
          <p id="email-hint" className="mt-1 text-xs text-ink-muted">
            {t("steamSignIn.emailHint")}
          </p>
          <FieldError message={errors.email} />
        </div>
        <FieldError message={problem} />
        <Agreement />
        <SubmitButton className="w-full" pendingLabel={t("auth.working")}>
          {t("auth.submitSignUp")}
        </SubmitButton>
      </form>
      <p className="mt-8 text-center text-sm text-ink-muted">
        {t("auth.haveAccount")}{" "}
        <Link
          href="/sign-in?next=/settings/connections"
          className="font-semibold text-signal-text underline"
        >
          {t("steamSignIn.connectInstead")}
        </Link>
      </p>
    </div>
  );
}
