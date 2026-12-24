"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";

export function SpoilerTitle({
  title,
  href,
  hidden,
}: {
  title: string;
  href?: string;
  hidden: boolean;
}) {
  const [revealed, setRevealed] = useState(!hidden);
  if (!revealed) {
    return (
      <button type="button" className="community-spoiler-title" onClick={() => setRevealed(true)}>
        <span aria-hidden="true">▧</span> {t("community.spoilerTitle")}
        <span className="community-reveal-hint">{t("community.revealTitle")}</span>
      </button>
    );
  }
  return href ? (
    <Link href={href} className="hover:text-signal-text">
      {title}
    </Link>
  ) : (
    <span>{title}</span>
  );
}
