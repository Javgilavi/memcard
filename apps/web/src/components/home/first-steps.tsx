import { ENOUGH_GAMES, type FirstSteps as Steps } from "@memcard/core";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { integrationsAvailable } from "@/lib/integrations";
import { Strip } from "./strip";

/**
 * What's left to do for a new player's card to say something about them, until they've done it or
 * close it: an empty front page doesn't say where to start.
 */
export function FirstSteps({ steps, closeAs }: { steps: Steps; closeAs: string }) {
  const list = [
    { step: "games", done: steps.games >= ENOUGH_GAMES, href: "/start" },
    {
      step: "rate",
      done: steps.rated >= ENOUGH_GAMES,
      href: steps.games > 0 ? "/rate" : "/start",
    },
    { step: "follow", done: steps.following, href: "/people" },
    { step: "connect", done: steps.connected, href: "/settings/connections" },
  ] as const;
  const { riot } = integrationsAvailable();
  const done = list.filter((one) => one.done).length;
  const next = list.find((one) => !one.done);

  return (
    <Strip
      tall
      label={t("start.stepsTitle")}
      closing={{ strip: "steps", value: closeAs, label: t("start.stepsClose") }}
    >
      <div className="flex items-baseline gap-3 pr-9">
        <h2 className="text-lg font-bold">{t("start.stepsTitle")}</h2>
        <p className="font-mono text-xs text-ink-muted">
          {t("start.stepsDone", { done, total: list.length })}
        </p>
      </div>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {list.map((one, place) => (
          <li
            key={one.step}
            className={`relative flex items-start gap-3 border p-3 transition-colors hover:border-signal ${
              one === next ? "border-signal bg-signal/8" : "border-line"
            }`}
          >
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-items-center rounded-sm font-mono text-xs font-semibold ${
                one.done ? "bg-signal text-on-signal" : "border border-dashed border-ink-muted"
              }`}
            >
              {one.done ? "✓" : place + 1}
            </span>
            <div className="min-w-0 text-sm leading-snug">
              <Link
                href={one.href}
                className="font-bold outline-none after:absolute after:inset-0 focus-visible:after:outline-2"
              >
                {one.step === "connect" && !riot
                  ? t("start.step.connect.steam")
                  : t(`start.step.${one.step}.title`)}
              </Link>
              {one.done ? <span className="sr-only"> {t("start.stepDone")}</span> : null}
              <span className="block text-ink-muted">{t(`start.step.${one.step}.body`)}</span>
            </div>
          </li>
        ))}
      </ol>
    </Strip>
  );
}
