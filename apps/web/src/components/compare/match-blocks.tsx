const BLOCKS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** How close two tastes are, as ten blocks that fill up. Whatever says the number goes beside them. */
export function MatchBlocks({ percent, size = "md" }: { percent: number; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex ${size === "sm" ? "gap-[3px]" : "gap-1 sm:gap-1.5"}`}
    >
      {BLOCKS.map((block) => (
        <span
          key={block}
          className={`relative border border-signal ${size === "sm" ? "size-2.5" : "size-5 sm:size-6"}`}
        >
          <span
            className="match-fill absolute inset-y-0 left-0 bg-signal"
            style={
              {
                width: `${Math.min(Math.max(percent - block * 10, 0), 10) * 10}%`,
                "--i": block,
              } as React.CSSProperties
            }
          />
        </span>
      ))}
    </span>
  );
}
