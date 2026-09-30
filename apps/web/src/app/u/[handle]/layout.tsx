import { getUserCounts } from "@memcard/core";
import { getDb } from "@memcard/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass, Mono } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getViewer } from "@/lib/session";
import { loadProfile } from "./load";

export default async function ProfileLayout({
  params,
  children,
}: {
  params: Promise<{ handle: string }>;
  children: React.ReactNode;
}) {
  const { handle } = await params;
  const profile = await loadProfile(handle);
  if (!profile) notFound();
  const [counts, viewer] = await Promise.all([getUserCounts(getDb(), profile.id), getViewer()]);
  const base = `/u/${profile.handle}`;
  const tabs = [
    { href: base, label: t("nav.profile") },
    { href: `${base}/diary`, label: t("nav.diary") },
    { href: `${base}/queue`, label: t("nav.queue") },
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-line pb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-4xl font-bold">{profile.name}</h1>
          <Mono>{`@${profile.handle} · ${t("profile.joined", { date: formatDate(profile.createdAt, "short") })}`}</Mono>
          {profile.bio ? <p className="mt-3 max-w-prose">{profile.bio}</p> : null}
        </div>
        <dl className="flex gap-6">
          {(["saves", "finishedThisYear", "queued", "reviews"] as const).map((key) => (
            <div key={key} className="text-center">
              <dd className="font-display text-2xl font-bold">{counts[key]}</dd>
              <dt className="font-mono text-[11px] text-ink-muted">{t(`profile.counts.${key}`)}</dt>
            </div>
          ))}
        </dl>
        {viewer?.id === profile.id ? (
          <Link href="/settings" className={buttonClass("secondary", "px-3 py-1.5")}>
            {t("profile.editProfile")}
          </Link>
        ) : null}
        <nav className="flex w-full gap-6 text-sm font-semibold" aria-label="Profile sections">
          {tabs.map((tab) => (
            <Link key={tab.href} href={tab.href} className="text-ink-muted hover:text-ink">
              {tab.label}
            </Link>
          ))}
        </nav>
      </header>
      {children}
    </div>
  );
}
