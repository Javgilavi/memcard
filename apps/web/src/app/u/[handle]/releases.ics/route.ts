import { calendarFile } from "@/lib/feed-files";

/** The release days of the games a player wants, for their calendar. */
export const GET = async (_request: Request, { params }: { params: Promise<{ handle: string }> }) =>
  calendarFile((await params).handle);
