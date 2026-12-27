const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * What Home shows at its top until the player closes it. A cookie remembers each, and its value
 * says which one was closed: the puzzle of a day (YYYY-MM-DD, UTC), the goal or the Wrapped of a
 * year, a month (YYYY-MM), the first steps of a player. The next one shows again. They last longer than what they
 * hide.
 */
export const HOME_STRIPS = {
  steps: { cookie: "memcard-steps-hidden", seconds: 365 * DAY },
  daily: { cookie: "memcard-daily-hidden", seconds: 26 * HOUR },
  goal: { cookie: "memcard-goal-hidden", seconds: 60 * DAY },
  wrapped: { cookie: "memcard-wrapped-hidden", seconds: 70 * DAY },
  month: { cookie: "memcard-month-hidden", seconds: 10 * DAY },
} as const;

export type HomeStrip = keyof typeof HOME_STRIPS;
