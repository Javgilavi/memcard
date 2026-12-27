import { createTestDb, insertGame, insertUser, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  escapeMarkup,
  listDiary,
  listDiaryNews,
  logSave,
  rateGame,
  updateSave,
  utcDay,
  writeCalendar,
  writeFeed,
} from "../src/index.ts";

const about = { name: "Ana's games", url: "https://example.test/u/ana", writtenOn: "2026-12-27" };

describe("a calendar other programs read", () => {
  it("has one whole day for each game, that doesn't make anyone busy", () => {
    const calendar = writeCalendar(about, [
      {
        uid: "one@example.test",
        day: "2026-12-31",
        title: "Hades III",
        about: "Out today",
        url: "https://example.test/games/hades-iii",
      },
    ]);
    expect(calendar.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(calendar.split("\r\n")).toEqual(
      expect.arrayContaining([
        "NAME:Ana's games",
        "REFRESH-INTERVAL;VALUE=DURATION:P1D",
        "UID:one@example.test",
        "DTSTAMP:20261227T000000Z",
        "DTSTART;VALUE=DATE:20261231",
        "DTEND;VALUE=DATE:20270101",
        "SUMMARY:Hades III",
        "TRANSP:TRANSPARENT",
      ]),
    );
    expect(writeCalendar(about, [])).not.toContain("VEVENT");
  });

  it("keeps commas, line breaks and long titles whole", () => {
    const title = `Sid Meier's; Pirates, \\ ${"勇者🎮".repeat(30)}`;
    const calendar = writeCalendar(about, [
      { uid: "x", day: "2027-02-28", title, about: "One\r\nTwo\u0000", url: "https://a.test" },
    ]);
    for (const line of calendar.split("\r\n"))
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    // As a calendar reads it: the lines joined again, and the marks taken away.
    const whole = calendar.replaceAll("\r\n ", "").split("\r\n");
    const read = (name: string) =>
      whole
        .find((line) => line.startsWith(`${name}:`))
        ?.slice(name.length + 1)
        .replaceAll("\\n", "\n")
        .replace(/\\([\\;,])/g, "$1");
    expect(read("SUMMARY")).toBe(title);
    expect(read("DESCRIPTION")).toBe("One\nTwo");
    expect(calendar).not.toContain("\ufffd");
  });
});

describe("a feed other programs read", () => {
  it("escapes what players write, once for the XML and once for the HTML in it", () => {
    const feed = writeFeed(
      {
        title: "Tom & <Jerry>",
        description: "d",
        url: "https://example.test/u/tom?a=1&b=2",
        self: "https://example.test/u/tom/diary.xml",
        language: "en",
      },
      [
        {
          url: "https://example.test/saves/1",
          title: "Hades, 4½/5",
          html: `<p>${escapeMarkup("<script>alert('x')</script>\u0007\ud800")}</p>`,
          at: new Date("2026-12-27T10:00:00Z"),
        },
      ],
    );
    expect(feed).toContain("<title>Tom &amp; &lt;Jerry&gt;</title>");
    expect(feed).toContain("<link>https://example.test/u/tom?a=1&amp;b=2</link>");
    expect(feed).toContain("<pubDate>Sun, 27 Dec 2026 10:00:00 GMT</pubDate>");
    expect(feed).toContain(
      "&lt;p&gt;&amp;lt;script&amp;gt;alert(&amp;#39;x&amp;#39;)&amp;lt;/script&amp;gt;&lt;/p&gt;",
    );
    expect(feed).not.toContain("<script");
    expect(feed).not.toContain("\u0007");
  });
});

describe("what's news in a diary", () => {
  const db = createTestDb();
  afterAll(() => db.close());
  beforeEach(() => resetDb(db));

  it("is what was logged last, and what a connected account's games were finished since", async () => {
    const ana = await insertUser(db);
    const [old, reviewed, rated, finished] = await Promise.all([
      insertGame(db, { title: "Old" }),
      insertGame(db, { title: "Reviewed" }),
      insertGame(db, { title: "Only rated" }),
      insertGame(db, { title: "Brought and finished" }),
    ]);
    // Rated as games played some time or other, like the ones an account brings.
    await rateGame(db, ana.id, rated.id, 8, { played: true });
    await rateGame(db, ana.id, finished.id, 9, { played: true });
    const brought = (await listDiary(db, ana.id)).find(({ game }) => game.id === finished.id);
    const first = await logSave(db, ana.id, {
      gameId: reviewed.id,
      finishedOn: "2026-06-01",
      rating: 10,
      review: { body: "So good" },
    });
    // Logged last, though it was played long before.
    await logSave(db, ana.id, { gameId: old.id, finishedOn: "2019-01-01" });
    const titles = async () => (await listDiaryNews(db, ana.id)).map(({ game }) => game.title);
    expect(await titles()).toEqual(["Old", "Reviewed"]);

    await updateSave(db, ana.id, brought?.id ?? "", { finishedOn: utcDay(), rating: 9 });
    expect((await titles()).sort()).toEqual(["Brought and finished", "Old", "Reviewed"]);

    const news = await listDiaryNews(db, ana.id);
    const review = news.find(({ id }) => id === first.id);
    expect(review?.review?.body).toBe("So good");
    expect(review?.at).toBeInstanceOf(Date);
    expect(await listDiaryNews(db, ana.id, { limit: 1 })).toHaveLength(1);
  });
});
