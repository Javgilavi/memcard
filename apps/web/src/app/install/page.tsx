import type { Metadata } from "next";
import { InstallNow } from "@/components/install/install-now";
import { SectionTitle } from "@/components/ui/primitives";
import { QrCode } from "@/components/ui/qr-code";
import { PageTransition } from "@/components/ui/transitions";
import { t } from "@/lib/i18n";
import { openGraphBase } from "@/lib/site";

const title = t("install.title");
const description = t("install.description");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/install" },
  openGraph: { ...openGraphBase, title, description, url: "/install" },
};

const PERKS = ["icon", "notifications", "sharing"] as const;
const DEVICES = ["iphone", "android", "computer"] as const;
const STEPS = ["one", "two", "three"] as const;

/** How to have memcard as an app. Written for every device, since the page is the same for all. */
export default function InstallPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-10">
        <header className="space-y-4">
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="text-ink-muted">{t("install.intro")}</p>
          <ul className="list-disc space-y-1.5 pl-5">
            {PERKS.map((perk) => (
              <li key={perk}>{t(`install.perk.${perk}`)}</li>
            ))}
          </ul>
          <InstallNow />
        </header>
        {/* A phone can't read its own screen. */}
        <figure className="hidden items-center gap-6 border border-line bg-surface p-5 lg:flex">
          <QrCode path="/install" label={t("install.code")} />
          <figcaption className="max-w-60">
            <p className="font-bold">{t("install.codeTitle")}</p>
            <p className="mt-1 text-ink-muted">{t("install.codeHow")}</p>
          </figcaption>
        </figure>
        {DEVICES.map((device) => (
          <section key={device} aria-labelledby={device}>
            <SectionTitle>
              <span id={device}>{t(`install.${device}.title`)}</span>
            </SectionTitle>
            <ol className="space-y-3">
              {STEPS.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-7 shrink-0 place-items-center border border-line bg-surface font-mono text-sm font-bold"
                  >
                    {index + 1}
                  </span>
                  <span className="pt-0.5">{t(`install.${device}.${step}`)}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-ink-muted">{t(`install.${device}.note`)}</p>
          </section>
        ))}
      </div>
    </PageTransition>
  );
}
