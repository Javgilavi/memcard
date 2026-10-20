import { createTestDb, resetDb } from "@memcard/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deleteMediaFile, deleteUserMediaFiles, getMediaFile, putMediaFile } from "../src/index.ts";

const db = createTestDb();
afterAll(() => db.close());
beforeEach(() => resetDb(db));

describe("media files in the database", () => {
  it("stores, replaces, reads back byte for byte, and deletes", async () => {
    const key = "avatars/user1-abc123.webp";
    const bytes = Buffer.from([0, 1, 2, 250, 255]);
    await putMediaFile(db, key, bytes);
    expect(await getMediaFile(db, key)).toEqual(bytes);

    const replaced = Buffer.from("RIFF....WEBP");
    await putMediaFile(db, key, replaced);
    expect(await getMediaFile(db, key)).toEqual(replaced);

    await deleteMediaFile(db, key);
    expect(await getMediaFile(db, key)).toBeNull();
  });

  it("returns null for a key that was never stored", async () => {
    expect(await getMediaFile(db, "avatars/missing.webp")).toBeNull();
  });

  it("deletes every picture one user uploaded, and only theirs", async () => {
    const bytes = Buffer.from([1]);
    const keys = {
      current: "avatars/user1-aaaaaaaaaaaa.webp",
      replaced: "avatars/user1-bbbbbbbbbbbb.webp",
      longerId: "avatars/user10-cccccccccccc.webp",
      someoneElse: "avatars/user2-dddddddddddd.webp",
    };
    for (const key of Object.values(keys)) await putMediaFile(db, key, bytes);
    await deleteUserMediaFiles(db, "user1");
    expect(await getMediaFile(db, keys.current)).toBeNull();
    expect(await getMediaFile(db, keys.replaced)).toBeNull();
    expect(await getMediaFile(db, keys.longerId)).toEqual(bytes);
    expect(await getMediaFile(db, keys.someoneElse)).toEqual(bytes);
  });
});
