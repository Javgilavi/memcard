import type { Metadata } from "next";
import { t } from "./i18n";

/**
 * What `generateMetadata` answers for something that doesn't exist, the same as app/not-found.tsx.
 * With nothing, the tab would take the site's own title once the page is alive.
 */
export const MISSING: Metadata = { title: t("errors.notFoundTitle") };
