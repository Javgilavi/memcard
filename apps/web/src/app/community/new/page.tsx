import { getDb } from "@memcard/db";
import { games } from "@memcard/db/schema";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadEditor } from "@/components/community/thread-editor";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { t } from "@/lib/i18n";
import { firstValues } from "@/lib/search-params";
import { requireViewer } from "@/lib/session";
import { createThreadAction } from "../actions";

export const metadata: Metadata = { title: t("community.newTitle") };

export default async function NewThreadPage({
  searchParams,
}: {
  searchParams: Promise<{ game?: string }>;
}) {
  if (!communityAvailable()) notFound();
  const { game: slug } = firstValues(await searchParams);
  // Keep the game through sign-in, so the thread still starts about it.
  await requireViewer(slug ? `/community/new?game=${encodeURIComponent(slug)}` : "/community/new");
  const [game] = slug
    ? await getDb()
        .select({ id: games.id, slug: games.slug, title: games.title })
        .from(games)
        .where(eq(games.slug, slug))
    : [];
  return (
    <PageTransition>
      <div className="community-form-page">
        <Link href={game ? `/games/${game.slug}` : "/community"} className="community-back-link">
          ← {t("community.cancel")}
        </Link>
        <p className="community-overline">COMMUNITY / NEW THREAD</p>
        <h1>{t("community.newTitle")}</h1>
        <p className="community-form-intro">{t("community.intro")}</p>
        <ThreadEditor
          action={createThreadAction}
          draftName={`discussion:new:${game?.slug ?? ""}`}
          initial={
            game
              ? { game, kind: "debate", topic: "general", title: "", body: "", hasSpoilers: false }
              : undefined
          }
          cancelHref={game ? `/games/${game.slug}` : "/community"}
        />
      </div>
    </PageTransition>
  );
}
