/** Ratings are stored as 1–10 and shown as 0.5–5 blocks. */
export function ratingToBlocks(rating: number): number {
  return rating / 2;
}

export function blocksToRating(blocks: number): number {
  return Math.round(blocks * 2);
}

/** "4½" style label for a stored rating. */
export function formatBlocks(rating: number): string {
  const whole = Math.floor(rating / 2);
  return rating % 2 === 0 ? `${whole}` : whole === 0 ? "½" : `${whole}½`;
}

/** Average of stored ratings as blocks, to one decimal place. */
export function formatAverage(avg: number | null): string | null {
  return avg === null ? null : (avg / 2).toFixed(1);
}
