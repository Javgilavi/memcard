/**
 * What other programs read of a player by themselves: their diary, for feed readers, and the
 * release days of the games they want, for calendars. Both show what their public pages do.
 */
const address = (handle: string, file: string) => `/u/${encodeURIComponent(handle)}/${file}`;

export const feedPath = (handle: string) => address(handle, "diary.xml");
export const calendarPath = (handle: string) => address(handle, "releases.ics");

/** For a page's metadata: browsers and feed readers find the feed from there. */
export const feedLink = (handle: string, title: string) => ({
  types: { "application/rss+xml": [{ url: feedPath(handle), title }] },
});

/** How far ahead a calendar goes, how long a game stays in it, and how many fit. */
export const CALENDAR = { ahead: 1500, behind: 120, limit: 300 };
