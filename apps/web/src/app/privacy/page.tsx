import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { privacy } from "@/content/legal";
import { t } from "@/lib/i18n";
import { openGraphBase } from "@/lib/site";

const title = t("legal.privacyTitle");
const description = t("legal.privacyDescription");

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { ...openGraphBase, title, description, url: "/privacy" },
};

export default function PrivacyPage() {
  return <LegalPage title={title} sections={privacy} />;
}
