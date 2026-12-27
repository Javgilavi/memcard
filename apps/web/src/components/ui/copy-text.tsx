"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import { buttonClass } from "./primitives";
import { useToast } from "./toast";

/** Something to paste somewhere else: the text itself, chosen whole with a tap, and a copy button. */
export function CopyText({ text, label, rows }: { text: string; label: string; rows: number }) {
  const [copied, setCopied] = useState("");
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(""), 2500);
    } catch {
      toast(t("share.failed"), "error");
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        readOnly
        value={text}
        rows={rows}
        spellCheck={false}
        aria-label={label}
        onFocus={(event) => event.currentTarget.select()}
        className="block w-full resize-none border border-line bg-surface px-3 py-2 font-mono text-base break-all sm:text-xs"
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={copy} className={buttonClass("secondary")}>
          {t("copy.button")}
        </button>
        <span role="status" className="text-sm font-semibold">
          {copied === text ? t("copy.done") : ""}
        </span>
      </div>
    </div>
  );
}
