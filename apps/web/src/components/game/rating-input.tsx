"use client";

import { formatBlocks } from "@memcard/core/ratings";
import { type KeyboardEvent, type MouseEvent, useState } from "react";
import { t } from "@/lib/i18n";

/**
 * Five blocks to rate with: tap the left half of a block for a half. Arrows change by half a
 * block, Home/End jump, Delete clears. `value` is 1–10, or 0 for no rating.
 */
export function RatingSlider({
  value,
  onChange,
  onPick = onChange,
  onEnter,
  onHover,
  label = t("save.rating"),
  large = false,
}: {
  value: number;
  /** A change with the keyboard, half a block at a time. */
  onChange: (value: number) => void;
  /** A choice made by tapping or clicking. */
  onPick?: (value: number) => void;
  onEnter?: () => void;
  /** What the pointer is over, or null. */
  onHover?: (value: number | null) => void;
  /** Says what is rated, on a page with several. */
  label?: string;
  large?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value;

  function point(at: number | null) {
    setHover(at);
    onHover?.(at);
  }

  // The blocks are drawn inside one slider, so the pointer is read here, not per block.
  function valueAt(event: MouseEvent<HTMLElement>) {
    const block = (event.target as HTMLElement).closest<HTMLElement>("[data-block]");
    if (!block) return null;
    const rect = block.getBoundingClientRect();
    const leftHalf = event.clientX - rect.left < rect.width / 2;
    return Number(block.dataset.block) * 2 - (leftHalf ? 1 : 0);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && onEnter) {
      event.preventDefault();
      onEnter();
      return;
    }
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
      onChange(next);
    }
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={10}
      aria-valuenow={value}
      aria-valuetext={
        value ? t("save.ratingBlocks", { blocks: formatBlocks(value) }) : t("save.ratingNone")
      }
      onKeyDown={onKeyDown}
      onPointerMove={(e) => {
        const at = valueAt(e);
        if (at !== null) point(at);
      }}
      onPointerLeave={() => point(null)}
      onClick={(e) => {
        const next = valueAt(e);
        if (next === null) return;
        point(null);
        onPick(next);
      }}
      className={`flex cursor-pointer rounded-sm ${large ? "touch-manipulation gap-1.5" : "gap-1"}`}
      data-testid="rating-input"
    >
      {[1, 2, 3, 4, 5].map((block) => {
        const fill = shown >= block * 2 ? 1 : shown === block * 2 - 1 ? 0.5 : 0;
        return (
          <span
            key={block}
            data-block={block}
            className={`relative border-2 border-signal transition active:scale-95 ${large ? "size-12 sm:size-14" : "size-9"}`}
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
  );
}

/** The rating in a form: submits its value (1–10, or empty) through a hidden input. */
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

  return (
    <div className="flex items-center gap-3">
      <RatingSlider
        value={value}
        onChange={setValue}
        onPick={(next) => setValue(next === value ? 0 : next)}
        onHover={setHover}
      />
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
