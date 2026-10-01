/** The notched card mark with five rating blocks, plus the wordmark. See design/logo-concept.svg. */
export function Logo({ withWordmark = true }: { withWordmark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <svg viewBox="0 0 100 112" className="h-8 w-auto" aria-hidden="true">
        <path
          d="M8 0 H74 L100 26 V104 a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8 V8 a8 8 0 0 1 8 -8 Z"
          fill="var(--signal)"
        />
        <rect x="14" y="16" width="50" height="22" rx="3" fill="var(--paper)" />
        <g fill="var(--paper)">
          <rect x="14" y="80" width="12" height="16" />
          <rect x="30" y="80" width="12" height="16" />
          <rect x="46" y="80" width="12" height="16" />
          <rect x="62" y="80" width="12" height="16" />
          <rect x="78" y="80" width="6" height="16" />
        </g>
        <rect
          x="78.75"
          y="80.75"
          width="10.5"
          height="14.5"
          fill="none"
          stroke="var(--paper)"
          strokeWidth="1.5"
        />
      </svg>
      {withWordmark ? (
        <span className="hidden font-display text-2xl font-bold tracking-[-0.04em] min-[420px]:inline">
          memcard
        </span>
      ) : null}
    </span>
  );
}
