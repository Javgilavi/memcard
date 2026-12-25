import { formatRelease } from "@/lib/format";

/** When a game to come is out, under its card. Browsers may write a month differently (Sep, Sept). */
export function ReleaseDay({ date }: { date: string }) {
  return (
    <p className="mt-1.5 text-center font-mono text-xs text-ink-muted" suppressHydrationWarning>
      {formatRelease(date, "short")}
    </p>
  );
}
