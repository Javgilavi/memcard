import { describe, expect, it } from "vitest";
import { GENRE_STYLES } from "../src/genres.ts";

/** WCAG 2 relative luminance and contrast ratio. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("genre card colours", () => {
  it.each(Object.entries(GENRE_STYLES))("%s text meets WCAG AA on its frame", (_slug, style) => {
    expect(contrast(style.frame, style.onFrame)).toBeGreaterThanOrEqual(4.5);
  });
});
