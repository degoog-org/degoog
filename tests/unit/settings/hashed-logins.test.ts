import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { createHash } from "crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

type Tokens =
  typeof import("../../../src/server/utils/settings/settings-tokens");

const MODULE = join(
  import.meta.dir,
  "../../../src/server/utils/settings/settings-tokens.ts",
);
const dir = mkdtempSync(join(tmpdir(), "degoog-hashed-logins-"));
const file = join(dir, "settings-tokens.json");
const ENV = {
  DEGOOG_SETTINGS_TOKENS_FILE: file,
  DEGOOG_SETTINGS_PASSWORDS: "alpha",
};
const before = Object.fromEntries(
  Object.keys(ENV).map((name) => [name, process.env[name]]),
);
const PEOPLE = Array.from({ length: 50 }, (_, i) =>
  createHash("sha256").update(`person ${i}`).digest("hex"),
);
const WAIT_MS = 10_000;

let boots = 0;

const start = async (): Promise<Tokens> =>
  import(`${MODULE}?hashed=${++boots}`) as Promise<Tokens>;

const until = async (isDone: () => boolean): Promise<void> => {
  const deadline = Date.now() + WAIT_MS;
  while (!isDone() && Date.now() < deadline) await Bun.sleep(5);
  expect(isDone()).toBe(true);
};

const saved = (): string => readFileSync(file, "utf-8");
const isSignedIn = (tokens: Tokens, token: string): boolean =>
  tokens.tokenStore.get(token) !== undefined;
const hasNobodysToken = (): boolean =>
  PEOPLE.every((token) => !saved().includes(token));
const writeOldFile = (): void => {
  const expires = Date.now() + 60_000;
  writeFileSync(
    file,
    JSON.stringify(Object.fromEntries(PEOPLE.map((t) => [t, expires]))),
  );
};

beforeAll(() => Object.assign(process.env, ENV));
beforeEach(writeOldFile);
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("saved logins", () => {
  test("an old file is converted at the start and everybody stays signed in", async () => {
    const first = await start();
    await until(() => isSignedIn(first, PEOPLE[0]));
    expect(PEOPLE.every((token) => isSignedIn(first, token))).toBe(true);
    await until(hasNobodysToken);

    const second = await start();
    await until(() => isSignedIn(second, PEOPLE[0]));
    expect(PEOPLE.every((token) => isSignedIn(second, token))).toBe(true);
  });

  test("what is in the file doesn't sign anybody in", async () => {
    const first = await start();
    await until(hasNobodysToken);
    const keys = Object.keys(JSON.parse(saved()));
    const second = await start();
    await until(() => isSignedIn(second, PEOPLE[0]));
    for (const tokens of [first, second])
      for (const key of keys) {
        expect(isSignedIn(tokens, key)).toBe(false);
        expect(isSignedIn(tokens, key.replace("sha256:", ""))).toBe(false);
      }
  });

  test("a file with both kinds keeps everybody", async () => {
    const first = await start();
    await until(hasNobodysToken);
    const late = "f".repeat(64);
    const mixed = { ...JSON.parse(saved()), [late]: Date.now() + 60_000 };
    writeFileSync(file, JSON.stringify(mixed));
    const second = await start();
    await until(() => isSignedIn(second, late));
    expect(PEOPLE.every((token) => isSignedIn(second, token))).toBe(true);
    await until(() => !saved().includes(`"${late}"`));
    expect(first.tokenStore.size()).toBe(PEOPLE.length);
  });

  test("signing out also removes it from the file", async () => {
    const tokens = await start();
    await until(() => isSignedIn(tokens, PEOPLE[0]));
    tokens.tokenStore.delete(PEOPLE[0]);
    await until(
      () =>
        hasNobodysToken() &&
        Object.keys(JSON.parse(saved())).length === PEOPLE.length,
    );
    const next = await start();
    await until(() => isSignedIn(next, PEOPLE[1]));
    expect(isSignedIn(next, PEOPLE[0])).toBe(false);
  });

  test(
    "a start that is cut off at any moment loses nobody",
    async () => {
      for (let cut = 0; cut < 12; cut++) {
        writeOldFile();
        const child = Bun.spawn(
          [
            process.execPath,
            "-e",
            `await import(${JSON.stringify(MODULE)}); console.log("started"); setInterval(() => {}, 1000);`,
          ],
          { env: { ...process.env }, stdout: "pipe", stderr: "ignore" },
        );
        await child.stdout.getReader().read();
        await Bun.sleep(150 + cut * 8);
        child.kill("SIGKILL");
        await child.exited;

        const next = await start();
        await until(() => isSignedIn(next, PEOPLE[0]));
        expect(PEOPLE.every((token) => isSignedIn(next, token))).toBe(true);
      }
    },
    WAIT_MS * 6,
  );
});
