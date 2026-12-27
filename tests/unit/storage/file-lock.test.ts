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
