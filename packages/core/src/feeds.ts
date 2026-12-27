/**
 * The two formats other programs read by themselves: calendars (iCalendar, RFC 5545 and 7986) and
 * feed readers (RSS 2.0). Only how they're written: what goes in them is the caller's.
 */

export interface CalendarDay {
  /** Always the same for the same thing: a day that moves takes its place in the calendar. */
  uid: string;
  /** YYYY-MM-DD. */
  day: string;
  title: string;
  about: string;
  url: string;
}

const encoder = new TextEncoder();

/** A line has at most 75 bytes; what's left goes on after a space. Never cuts a letter in two. */
function fold(line: string) {
  const lines: string[] = [];
  let current = "";
  let size = 0;
  for (const letter of line) {
    const bytes = encoder.encode(letter).length;
    if (size + bytes > 75) {
      lines.push(current);
      current = " ";
      size = 1;
    }
    current += letter;
    size += bytes;
  }
  return [...lines, current].join("\r\n");
}

// Neither format allows control characters, or half of an emoji.
const clean = (text: string) =>
  text
    .replace(/\p{Surrogate}/gu, "")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: that's what they are
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]/g, "");

const calendarText = (text: string) =>
  clean(text)
    .replace(/[\\;,]/g, (letter) => `\\${letter}`)
    .replace(/\r\n|\r|\n/g, "\\n");

const compact = (day: string) => day.replaceAll("-", "");

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** A calendar of whole days that programs come back to by themselves, about once a day. */
export function writeCalendar(
  { name, url, writtenOn }: { name: string; url: string; writtenOn: string },
  days: CalendarDay[],
) {
  const called = calendarText(name);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//memcard//Release days//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    // The standard's name for each, and the older one that more programs know.
    `NAME:${called}`,
    `X-WR-CALNAME:${called}`,
    "REFRESH-INTERVAL;VALUE=DURATION:P1D",
    "X-PUBLISHED-TTL:P1D",
    `URL:${clean(url)}`,
    ...days.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${calendarText(event.uid)}`,
      `DTSTAMP:${compact(writtenOn)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(event.day)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(event.day))}`,
      `SUMMARY:${calendarText(event.title)}`,
      `DESCRIPTION:${calendarText(event.about)}`,
      `URL:${clean(event.url)}`,
      // A game coming out doesn't make anyone busy.
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Text for XML, and for the HTML inside it. */
export const escapeMarkup = (text: string) =>
  clean(text).replace(/[&<>"']/g, (letter) => ENTITIES[letter] ?? letter);

export interface RssItem {
  /** Its page, which is also what tells one item from another. */
  url: string;
  title: string;
  /** HTML: whoever writes it escapes the words in it (`escapeMarkup`). */
  html: string;
  at: Date;
}

/** An RSS feed, newest first. `self` is its own address. */
export function writeFeed(
  about: { title: string; description: string; url: string; self: string; language: string },
  items: RssItem[],
) {
  const tag = (name: string, text: string) => `<${name}>${escapeMarkup(text)}</${name}>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "<channel>",
    tag("title", about.title),
    tag("link", about.url),
    tag("description", about.description),
    tag("language", about.language),
    `<atom:link href="${escapeMarkup(about.self)}" rel="self" type="application/rss+xml"/>`,
    // In minutes: twice a day, as often as it's written again.
    tag("ttl", "720"),
    ...items.flatMap((item) => [
      "<item>",
      tag("title", item.title),
      tag("link", item.url),
      `<guid isPermaLink="true">${escapeMarkup(item.url)}</guid>`,
      tag("pubDate", item.at.toUTCString()),
      tag("description", item.html),
      "</item>",
    ]),
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}
