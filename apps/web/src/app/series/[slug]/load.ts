import "server-only";
import { getSeries } from "@memcard/core";
import { getDb } from "@memcard/db";
import { cache } from "react";

/** The series in the address, once per request. */
export const loadSeries = cache((slug: string) => getSeries(getDb(), slug));
