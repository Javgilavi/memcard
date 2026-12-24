import type { NoticeReason } from "@memcard/core";
import type { ReactNode } from "react";
import Link from "@/components/ui/link";
import { t } from "@/lib/i18n";
import { SectionTitle } from "../ui/primitives";
import { REASONS } from "./labels";

/** Things to decide about, or decided, of one kind. Left out when there are none. */
export function RowSection({ title, children }: { title: string; children: ReactNode[] }) {
  if (children.length === 0) return null;
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <ol className="space-y-3">{children}</ol>
    </section>
  );
}

/** One of them: why, what it's about, the words in question, and what a moderator can do. */
export function Row({
  reason,
  href,
  what,
  state,
  children,
  foot,
  actions,
}: {
  reason: NoticeReason;
  /** Where it is, if a moderator can still open it. */
  href?: string;
  what: string;
  /** How a decision stands. */
  state?: string;
  children?: ReactNode;
  foot?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li className="space-y-3 rounded-sm border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 font-semibold break-words">
          {href ? (
            <Link href={href} className="hover:text-signal-text">
              {what}
            </Link>
          ) : (
            what
          )}
        </p>
        <p className="font-mono text-xs text-ink-muted">
          <span className="text-signal-text">{t(REASONS[reason])}</span>
          {state ? ` · ${state}` : null}
        </p>
      </div>
      {children}
      {foot ? <p className="text-xs text-ink-muted">{foot}</p> : null}
      {actions}
    </li>
  );
}

/** Someone's words, under what they are. */
export function Words({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <figure className="space-y-1">
      {label ? <figcaption className="font-mono text-xs text-ink-muted">{label}</figcaption> : null}
      <blockquote className="border-l-4 border-line pl-3 text-sm break-words whitespace-pre-line">
        {children}
      </blockquote>
    </figure>
  );
}
