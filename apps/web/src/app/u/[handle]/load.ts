import { getProfileByHandle, getUserCounts } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";
import { socialAvailable } from "@/lib/social-availability";

/** Profile lookup shared by the layout and pages within one request. */
export const loadProfile = cache((handle: string) =>
  getProfileByHandle(getDb(), decodeURIComponent(handle)),
);

/** A profile's header counts, shared by the layout, the page's description and its share card. */
export const loadCounts = cache((userId: string) =>
  getUserCounts(getDb(), userId, { safety: socialAvailable() }),
);
