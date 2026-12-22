"use client";

import { formatBlocks } from "@memcard/core/ratings";
import { type KeyboardEvent, type MouseEvent, useState } from "react";
import { t } from "@/lib/i18n";

/**
 * Rating control: five blocks, tap the left half of a block for a half.
 * Keyboard: arrows change by half a block, Home/End jump, Delete clears.
 * Submits its value (1–10, or empty) through a hidden input.
 */
export function RatingInput({
  name,
  defaultValue,
}: {
  name: string;
  defaultValue?: number | null;
}) {
  const [value, setValue] = useState<number>(defaultValue ?? 0);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value;

  // The blocks are drawn inside one slider, so the pointer is read here, not per block.
  function valueAt(event: MouseEvent<HTMLElement>) {
    const block = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
    if (!block) return null;
    const rect = block.getBoundingClientRect();
    const leftHalf = event.clientX - rect.left < rect.width / 2;
    return Number(block.dataset.block) * 2 - (leftHalf ? 1 : 0);
  }

  function onKeyDown(event: KeyboardEvent) {
    const next = {
      ArrowRight: Math.min(10, value + 1),
      ArrowUp: Math.min(10, value + 1),
      ArrowLeft: Math.max(0, value - 1),
      ArrowDown: Math.max(0, value - 1),
      Home: 1,
      End: 10,
      Delete: 0,
      Backspace: 0,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setValue(next);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("save.rating")}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={value}
        aria-valuetext={
          value ? t("save.ratingBlocks", { blocks: formatBlocks(value) }) : t("save.ratingNone")
        }
        onKeyDown={onKeyDown}
        onPointerMove={(e) => {
          const at = valueAt(e);
          if (at !== null) setHover(at);
        }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const next = valueAt(e);
          if (next !== null) setValue(next === value ? 0 : next);
        }}
        className="flex cursor-pointer gap-1 rounded-sm"
        data-testid="rating-input"
      >
        {[1, 2, 3, 4, 5].map((block) => {
          const fill = shown >= block * 2 ? 1 : shown === block * 2 - 1 ? 0.5 : 0;
          return (
            <span
              key={block}
              data-block={block}
              className="relative size-9 border-2 border-signal transition active:scale-95"
            >
              <span
                // Re-keyed when the block's fill changes so the "write" pop replays.
                key={fill}
                className={`absolute inset-y-0 left-0 bg-signal transition-[width] duration-150 ${fill > 0 ? "block-pop" : ""}`}
                style={{ width: `${fill * 100}%` }}
              />
            </span>
          );
        })}
      </div>
      <span className="w-8 font-mono text-sm text-ink-muted">
        {shown ? formatBlocks(shown) : "–"}
      </span>
      {value > 0 ? (
        <button
          type="button"
          onClick={() => setValue(0)}
          className="text-sm text-ink-muted underline"
        >
          {t("save.clearRating")}
        </button>
      ) : null}
      <input type="hidden" name={name} value={value || ""} />
    </div>
  );
}
