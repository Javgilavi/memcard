/** As many letters as nearly every card has room for. */
const FITS = 16;

/**
 * What to call a game among the others of its series, whose long titles all start alike and would be
 * cut before they differ: `start` is what may be cut, `rest` what tells it apart. "The Legend of
 * Zelda: Breath of the Wild" is "Breath of the Wild", and "Final Fantasy VII" ends with its number.
 */
export function titleWithin(title: string, series?: string): { start: string; rest: string } {
  const whole = { start: "", rest: title };
  if (!series || title.length <= FITS) return whole;
  if (title.slice(0, series.length).toLowerCase() !== series.toLowerCase()) return whole;
  // The name ends there and a new one begins: not "Halogen", nor "Ori" in "Ori and the Blind Forest".
  const rest = title.slice(series.length).match(/^(?::|\s[-–—:])?\s+(?!\p{Ll})(\S.*)$/u)?.[1];
  if (!rest) return whole;
  const isNumber = /^[\dIVXLC]+(-\d+)?$/.test(rest);
  return isNumber ? { start: title.slice(0, -rest.length), rest } : { start: "", rest };
}
