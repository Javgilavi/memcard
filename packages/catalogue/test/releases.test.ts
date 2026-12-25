import { describe, expect, it } from "vitest";
import { releaseOf, type SteamItem, SteamStoreClient, steamReleases } from "../src/index.ts";
import { item } from "./steam-fixtures.ts";

const at = (date: string) => Date.parse(date) / 1000;
const released = (release: SteamItem["release"]) => releaseOf(item(1, { release }));

describe("when a game comes out, by Steam", () => {
  it("is the day it came out, wherever that was first", () => {
    expect(released({ steam_release_date: at("2026-12-25T18:00:00Z") })).toEqual({
      out: true,
      on: "2026-12-25",
      at: new Date("2026-12-25T18:00:00Z"),
    });
    // Out on a console years before: news on Steam, not a new game.
    expect(
      released({
        steam_release_date: at("2026-12-25T18:00:00Z"),
        original_release_date: at("2020-04-10T00:00:00Z"),
      }),
    ).toEqual({ out: true, on: "2020-04-10", at: new Date("2026-12-25T18:00:00Z") });
    expect(released({})).toBeNull();
    expect(released(undefined)).toBeNull();
  });

  it("is only what its page shows for one to come, whatever day comes with it", () => {
    const toCome = (coming_soon_display?: string) =>
      released({
        is_coming_soon: true,
        steam_release_date: at("2027-03-26T17:00:00Z"),
        coming_soon_display,
      });
    expect(toCome("date_full")).toEqual({ out: false, on: "2027-03-26", at: null });
    for (const vague of ["date_month", "date_quarter", "date_year"])
      expect(toCome(vague)).toEqual({ out: false, on: "2027-12-31", at: null });
    for (const none of ["text_comingsoon", "text_tba", "something new", undefined])
      expect(toCome(none)).toEqual({ out: false, on: null, at: null });
    expect(released({ is_coming_soon: true, coming_soon_display: "date_full" })).toEqual({
      out: false,
      on: null,
      at: null,
    });
  });
});

it("asks Steam for nothing but the releases, a hundred games at a time", async () => {
  const requests: { ids: { appid: number }[]; data_request: unknown }[] = [];
  const client = new SteamStoreClient({
    intervalMs: 0,
    sleep: async () => {},
    fetch: async (input) => {
      const request = JSON.parse(new URL(String(input)).searchParams.get("input_json") ?? "{}");
      requests.push(request);
      // It doesn't know the odd ones.
      const known = request.ids.filter(({ appid }: { appid: number }) => appid % 2 === 0);
      return Response.json({
        response: {
          store_items: known.map(({ appid }: { appid: number }) => ({
            appid,
            success: 1,
            visible: true,
            name: `Game ${appid}`,
            release: { steam_release_date: at("2026-12-25T18:00:00Z") },
          })),
        },
      });
    },
  });
  const said = await steamReleases(
    Array.from({ length: 150 }, (_, i) => i + 1),
    client,
  );
  expect(requests.map(({ ids }) => ids.length)).toEqual([100, 50]);
  expect(requests[0]?.data_request).toEqual({ include_release: true });
  expect(said.size).toBe(75);
  expect(said.get(2)).toMatchObject({ out: true, on: "2026-12-25" });
  expect(said.has(1)).toBe(false);
});

it("gives up at once when it's told to", async () => {
  let calls = 0;
  const client = new SteamStoreClient({
    attempts: 1,
    fetch: async () => {
      calls += 1;
      return new Response("Busy", { status: 503 });
    },
  });
  await expect(steamReleases([1], client)).rejects.toThrow("503");
  expect(calls).toBe(1);
});
