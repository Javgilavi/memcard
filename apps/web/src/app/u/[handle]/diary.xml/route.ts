import { diaryFeed } from "@/lib/feed-files";

/** A player's diary for feed readers (RSS). */
export const GET = async (_request: Request, { params }: { params: Promise<{ handle: string }> }) =>
  diaryFeed((await params).handle);
