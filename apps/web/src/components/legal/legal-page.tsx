import type { LegalSection } from "@/content/legal";
import { LEGAL_UPDATED } from "@/content/legal";
import { contactEmail } from "@/lib/contact";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { PageTransition } from "../ui/transitions";

/** A plain-words policy page: sections from content/legal.ts, then how to reach us. */
export function LegalPage({ title, sections }: { title: string; sections: LegalSection[] }) {
  const email = contactEmail();
  return (
    <PageTransition>
      <article className="mx-auto max-w-2xl space-y-8">
        <header>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mt-1 font-mono text-xs text-ink-muted">
            {t("legal.updated", { date: formatDate(LEGAL_UPDATED) })}
          </p>
        </header>
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-24 space-y-3">
            <h2 className="font-display text-xl font-bold">{section.title}</h2>
            {section.body.map((part) =>
              Array.isArray(part) ? (
                <ul key={part[0]} className="list-disc space-y-1.5 pl-5">
                  {part.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={part}>{part}</p>
              ),
            )}
          </section>
        ))}
        <section id="contact" className="scroll-mt-24 space-y-3">
          <h2 className="font-display text-xl font-bold">{t("legal.contactTitle")}</h2>
          {email ? (
            <p>
              {t("legal.contactLead")}{" "}
              <a href={`mailto:${email}`} className="font-semibold text-signal-text underline">
                {email}
              </a>
              .
            </p>
          ) : (
            <p>{t("legal.contactMissing")}</p>
          )}
        </section>
      </article>
    </PageTransition>
  );
}
