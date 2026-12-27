"use client";

import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import { SHOWCASE, showcasePath } from "@/lib/showcase";
import { buttonClass } from "../ui/primitives";
import { useToast } from "../ui/toast";

/** What to paste in each kind of place. Handles are letters, digits and _, so nothing needs escaping. */
const CODES = {
  github: (origin: string, handle: string) => `<a href="${origin}/u/${handle}">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${origin}${showcasePath(handle, "dark")}">
    <img src="${origin}${showcasePath(handle)}" alt="@${handle} on memcard" width="${SHOWCASE.width}">
  </picture>
</a>`,
  html: (origin: string, handle: string) =>
    `<a href="${origin}/u/${handle}"><img src="${origin}${showcasePath(handle)}" alt="@${handle} on memcard" width="${SHOWCASE.width}" height="${SHOWCASE.height}"></a>`,
  bbcode: (origin: string, handle: string) =>
    `[url=${origin}/u/${handle}][img]${origin}${showcasePath(handle)}[/img][/url]`,
} as const;

type Place = keyof typeof CODES;
const PLACES = Object.keys(CODES) as Place[];

/** A player's picture for other sites, and what to paste to have it there. */
export function Showcase({ handle, origin }: { handle: string; origin: string }) {
  const [place, setPlace] = useState<Place>("github");
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const id = useId();
  const code = CODES[place](origin, handle);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast(t("share.failed"), "error");
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">{t("showcase.lead")}</p>
      <picture className="block">
        <source media="(prefers-color-scheme: dark)" srcSet={showcasePath(handle, "dark")} />
        {/* biome-ignore lint/performance/noImgElement: it's drawn at the size it's shown at */}
        <img
          src={showcasePath(handle)}
          alt={t("showcase.alt")}
          width={SHOWCASE.width}
          height={SHOWCASE.height}
          loading="lazy"
          className="h-auto max-w-full"
        />
      </picture>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("showcase.where")}</legend>
        {PLACES.map((one) => (
          <label
            key={one}
            className="flex min-h-9 cursor-pointer items-center border border-line bg-surface px-3 text-sm font-semibold transition has-checked:border-signal has-checked:text-signal-text has-focus-visible:outline-2 has-focus-visible:outline-signal"
          >
            <input
              type="radio"
              name={`${id}-place`}
              checked={place === one}
              onChange={() => {
                setPlace(one);
                setCopied(false);
              }}
              className="sr-only"
            />
            {t(`showcase.${one}`)}
          </label>
        ))}
      </fieldset>
      <div className="space-y-2">
        <p className="text-sm text-ink-muted">{t(`showcase.${place}Hint`)}</p>
        <textarea
          readOnly
          value={code}
          rows={place === "github" ? 8 : 4}
          spellCheck={false}
          aria-label={t("showcase.code", { where: t(`showcase.${place}`) })}
          onFocus={(event) => event.currentTarget.select()}
          className="block w-full resize-none border border-line bg-surface px-3 py-2 font-mono text-base break-all sm:text-xs"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={copy} className={buttonClass("primary")}>
            {t("showcase.copy")}
          </button>
          <span role="status" className="text-sm font-semibold">
            {copied ? t("showcase.copied") : ""}
          </span>
        </div>
      </div>
      <p className="text-sm text-ink-muted">{t("showcase.when")}</p>
    </div>
  );
}
