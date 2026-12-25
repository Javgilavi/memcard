/**
 * What this browser has rated (or skipped: 0) since the site was loaded, by player and game. Coming
 * back to a page with the browser's Back shows the games it came with the first time, so what was
 * rated there is remembered here.
 */
export const ratedEarlier = new Map<string, number>();

export const ratedKey = (handle: string, gameId: string) => `${handle}/${gameId}`;
