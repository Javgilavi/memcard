import { showcaseCard } from "@/lib/showcase-card";

/** A player's picture for other sites, for dark ones (Settings has what to paste). */
export const GET = async (_request: Request, { params }: { params: Promise<{ handle: string }> }) =>
  showcaseCard((await params).handle, "dark");
