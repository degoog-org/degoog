import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const WRITERS = 4;
const WRITES_EACH = 10;
const STORE = join(import.meta.dir, "../../../src/server/utils/settings/server-settings.ts");

let dir = "";

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-lock-"));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("replicas writing the same settings file never drop each other's keys", async () => {
  const file = join(dir, "server-settings.json");
  await Bun.write(file, JSON.stringify({ wizard: true, instanceId: "shared", settings: {} }));
  const script = `
    const { updateInstanceSettings } = await import(${JSON.stringify(STORE)});
    for (let i = 0; i < ${WRITES_EACH}; i++) {
      await updateInstanceSettings({ [process.env.WRITER + "-" + i]: true });
    }
  `;
  const writers = Array.from({ length: WRITERS }, (_, i) =>
    Bun.spawn([process.execPath, "-e", script], {
      env: { ...process.env, WRITER: `w${i}`, DEGOOG_SERVER_SETTINGS_FILE: file, DEGOOG_VALKEY_URL: "" },
    }),
  );
  expect(await Promise.all(writers.map((w) => w.exited))).toEqual(Array(WRITERS).fill(0));

  const stored = JSON.parse(await readFile(file, "utf-8"));
  expect(Object.keys(stored.settings)).toHaveLength(WRITERS * WRITES_EACH);
}, 30_000);

test("a save still lands when the lock file is garbage", async () => {
  const { withFileLock } = await import("../../../src/server/utils/storage/file-lock");
  const file = join(dir, "garbage.json");
  await Bun.write(`${file}.lock`, "not a database at all ".repeat(40));
  expect(await withFileLock(file, async () => "saved")).toBe("saved");
});

test("a save still lands when another process never lets go of the lock", async () => {
  const { withFileLock } = await import("../../../src/server/utils/storage/file-lock");
  const file = join(dir, "stuck.json");
  const hog = new Database(`${file}.lock`, { create: true });
  hog.exec("BEGIN IMMEDIATE");
  try {
    expect(await withFileLock(file, async () => "saved")).toBe("saved");
  } finally {
    hog.close();
  }
}, 10_000);

test("replicas booting together on an empty folder agree on one instance id", async () => {
  const file = join(dir, "fresh", "server-settings.json");
  const script = `
    const { readServerSettings, updateInstanceSettings } = await import(${JSON.stringify(STORE)});
    if (process.env.SAVES) await updateInstanceSettings({ [process.env.SAVES]: true });
    console.log("id=" + (await readServerSettings()).instanceId);
  `;
  const boots = ["", "a", "", "b", "", "c"].map((saves) =>
    Bun.spawn([process.execPath, "-e", script], {
      env: { ...process.env, SAVES: saves, DEGOOG_SERVER_SETTINGS_FILE: file, DEGOOG_VALKEY_URL: "" },
    }),
  );
  const seen = await Promise.all(boots.map((boot) => new Response(boot.stdout).text()));
  const stored = JSON.parse(await readFile(file, "utf-8"));
  expect(stored.settings).toEqual({ a: true, b: true, c: true });
  for (const text of seen) expect(text).toContain(`id=${stored.instanceId}`);
}, 30_000);
