import "server-only";
import { getStudio } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";

/** The studio in the address, once per request. */
export const loadStudio = cache((slug: string) => getStudio(getDb(), slug));
