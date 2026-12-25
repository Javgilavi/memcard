import type { ReactNode } from "react";

/** A friendly placeholder for lists with nothing in them yet. */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="notch flex flex-col items-center gap-2 border border-dashed border-line bg-surface/60 px-6 py-10 text-center">
      <svg viewBox="0 0 10 12" className="idle-float h-10 w-auto text-ink-muted" aria-hidden="true">
        <path
          d="M1 0h6l3 3v8a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V1a1 1 0 0 1 1-1z"
          fill="currentColor"
          opacity="0.25"
        />
        <rect x="2" y="8" width="1" height="2" fill="currentColor" />
        <rect x="4" y="8" width="1" height="2" fill="currentColor" />
        <rect x="6" y="8" width="1" height="2" fill="currentColor" />
      </svg>
      <p className="font-display text-lg font-bold wrap-anywhere">{title}</p>
      {body ? <p className="max-w-sm text-sm text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
