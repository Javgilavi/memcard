/**
 * How much of something is done, turning to foil when it all is. For the eye only: the number is
 * always written next to it.
 */
export function ProgressBar({
  done,
  total,
  className = "",
}: {
  done: number;
  total: number;
  className?: string;
}) {
  const share = Math.min(1, done / total);
  return (
    <span
      aria-hidden="true"
      className={`block h-2.5 overflow-hidden rounded-full bg-ink/10 forced-colors:border ${className}`}
    >
      <span
        className={`badge-progress relative block h-full rounded-full ${share === 1 ? "holo" : "bg-signal"}`}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  );
}
