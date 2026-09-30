import { getProfileByHandle } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";

/** Profile lookup shared by the layout and pages within one request. */
export const loadProfile = cache((handle: string) =>
  getProfileByHandle(getDb(), decodeURIComponent(handle)),
);
