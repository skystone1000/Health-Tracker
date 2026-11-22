/**
 * The other direction: backups written by the Android app's `BackupCodec.encode` must import on the web.
 * The Kotlin test `BackupCodecTest.encodeWritesAndroidFixtures` writes `spec/vectors/backup/android-*.json`
 * in the Android repo; `scripts/sync-to-web.sh` there copies them here.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BackupSchema } from "../backup";
import { VECTORS_DIR } from "./write";

const DIR = resolve(VECTORS_DIR, "backup");
const files = readdirSync(DIR).filter((f) => f.startsWith("android-") && f.endsWith(".json"));

describe("imports Android exports", () => {
  it("has Android exports to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s parses with BackupSchema", (file) => {
    const data = JSON.parse(readFileSync(resolve(DIR, file), "utf-8"));
    const parsed = BackupSchema.safeParse(data);
    expect(parsed.error?.issues ?? []).toEqual([]);
    // Nothing is dropped: every slice Android wrote survives the web's parse.
    expect(parsed.data).toEqual(data);
  });
});
