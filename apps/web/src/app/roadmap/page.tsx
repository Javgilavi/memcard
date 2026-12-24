import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { SectionTitle } from "@/components/ui/primitives";
import { PageTransition } from "@/components/ui/transitions";
import { ROADMAP_STAGES, roadmap } from "@/content/updates";
import { t } from "@/lib/i18n";
import { openGraphBase } from "@/lib/site";

const title = t("updates.roadmapTitle");
const description = t("updates.roadmapDescription");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/roadmap" },
  openGraph: { ...openGraphBase, title, description, url: "/roadmap" },
};

/** The roadmap, from the same file as the changelog (content/updates.ts). */
export default function RoadmapPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-2xl space-y-10">
        <div>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mt-1 text-ink-muted">{t("updates.roadmapIntro")}</p>
        </div>
        {ROADMAP_STAGES.map((stage) => (
          <section key={stage} aria-labelledby={`stage-${stage}`}>
            <SectionTitle>
              <span id={`stage-${stage}`}>{t(`updates.stage.${stage}`)}</span>
            </SectionTitle>
            <ul className="space-y-4">
              {roadmap[stage].map((item) => (
                <li key={item.title}>
                  <h3 className="font-bold">{item.title}</h3>
                  <p className="mt-0.5 text-ink-muted">{item.body}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p>
          <Link href="/changelog" className="font-semibold text-signal-text hover:underline">
            {`${t("updates.seeChangelog")} →`}
          </Link>
        </p>
      </div>
    </PageTransition>
  );
}
