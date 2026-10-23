import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { guidelines } from "@/content/legal";
import { t } from "@/lib/i18n";
import { openGraphBase } from "@/lib/site";

const title = t("legal.guidelinesTitle");
const description = t("legal.guidelinesDescription");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/guidelines" },
  openGraph: { ...openGraphBase, title, description, url: "/guidelines" },
};

export default function GuidelinesPage() {
  return <LegalPage title={title} sections={guidelines} />;
}
