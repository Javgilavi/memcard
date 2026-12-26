import { getCommunityThread } from "@memcard/core";
import { getDb } from "@memcard/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadEditor } from "@/components/community/thread-editor";
import Link from "@/components/ui/link";
import { PageTransition } from "@/components/ui/transitions";
import { communityAvailable } from "@/lib/community-availability";
import { t } from "@/lib/i18n";
import { requireViewer } from "@/lib/session";
import { updateThreadAction } from "../../actions";

export const metadata: Metadata = { title: t("community.editTitle") };

export default async function EditThreadPage({ params }: { params: Promise<{ id: string }> }) {
  if (!communityAvailable()) notFound();
  const { id } = await params;
  const viewer = await requireViewer(`/community/${id}/edit`);
  const thread = await getCommunityThread(getDb(), id, viewer.id);
  if (!thread || thread.authorId !== viewer.id) notFound();
  return (
    <PageTransition>
      <div className="community-form-page">
        <Link href={`/community/${id}`} className="community-back-link">
          ← {t("community.cancel")}
        </Link>
        <p className="community-overline">COMMUNITY / EDIT</p>
        <h1>{t("community.editTitle")}</h1>
        <ThreadEditor
          editing
          action={updateThreadAction.bind(null, id)}
          draftName={`discussion:${id}`}
          initial={{
            game: { id: thread.gameId, title: thread.gameTitle },
            kind: thread.kind,
            topic: thread.topic,
            title: thread.title,
            body: thread.body,
            hasSpoilers: thread.hasSpoilers,
          }}
          cancelHref={`/community/${id}`}
        />
      </div>
    </PageTransition>
  );
}
