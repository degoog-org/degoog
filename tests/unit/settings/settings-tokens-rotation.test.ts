import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { createHash } from "crypto";
import { tmpdir } from "os";
import { join } from "path";

const dir = mkdtempSync(join(tmpdir(), "degoog-token-rotation-"));
const tokensFile = join(dir, "settings-tokens.json");
const saved = {
  file: process.env.DEGOOG_SETTINGS_TOKENS_FILE,
  passwords: process.env.DEGOOG_SETTINGS_PASSWORDS,
};
process.env.DEGOOG_SETTINGS_TOKENS_FILE = tokensFile;

let boots = 0;

type TokensModule = typeof import("../../../src/server/utils/settings/settings-tokens");

const boot = async (passwords: string | undefined): Promise<TokensModule> => {
  if (passwords === undefined) delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  else process.env.DEGOOG_SETTINGS_PASSWORDS = passwords;
  const mod = (await import(
    `../../../src/server/utils/settings/settings-tokens.ts?boot=${++boots}`
  )) as TokensModule;
  return mod;
};

const WRITTEN_WITHIN_MS = 10_000;

const written = async (expected: (raw: string) => boolean): Promise<string> => {
  const deadline = Date.now() + WRITTEN_WITHIN_MS;
  while (Date.now() < deadline) {
    const raw = existsSync(tokensFile) ? readFileSync(tokensFile, "utf-8") : "";
    if (raw && expected(raw)) return raw;
    await Bun.sleep(10);
  }
  throw new Error("the tokens file was not written in time");
};

const restored = async (mod: TokensModule, token: string): Promise<number | undefined> => {
  const deadline = Date.now() + WRITTEN_WITHIN_MS;
  while (mod.tokenStore.get(token) === undefined && Date.now() < deadline) await Bun.sleep(10);
  return mod.tokenStore.get(token);
};

const later = (): number => Date.now() + 60_000;

const hashed = (token: string): string =>
  `sha256:${createHash("sha256").update(token).digest("hex")}`;

afterAll(() => {
  if (saved.file === undefined) delete process.env.DEGOOG_SETTINGS_TOKENS_FILE;
  else process.env.DEGOOG_SETTINGS_TOKENS_FILE = saved.file;
  if (saved.passwords === undefined) delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  else process.env.DEGOOG_SETTINGS_PASSWORDS = saved.passwords;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => rmSync(tokensFile, { force: true }));

describe("persisted settings sessions and password rotation", () => {
  test("sessions survive a restart when the passwords are unchanged", async () => {
    const first = await boot("alpha,beta");
    first.tokenStore.set("keep-me", later());
    await written((raw) => raw.includes(hashed("keep-me")));

    const second = await boot("beta, alpha");
    expect(await restored(second, "keep-me")).toBeDefined();
  });

  test("changing DEGOOG_SETTINGS_PASSWORDS signs every session out on the next boot", async () => {
    const first = await boot("alpha");
    first.tokenStore.set("old-session", later());
    const before = JSON.parse(
      await written((raw) => raw.includes(hashed("old-session"))),
    ).__passwords;

    const second = await boot("rotated");
    const raw = await written((text) => JSON.parse(text).__passwords !== before);
    expect(raw).not.toContain(hashed("old-session"));
    expect(second.tokenStore.get("old-session")).toBeUndefined();
  });

  test("the fingerprint on disk is salted and never the password itself", async () => {
    const first = await boot("hunter2");
    first.tokenStore.set("s", later());
    const raw = await written((text) => text.includes("__passwords"));
    expect(raw).not.toContain("hunter2");
    expect(JSON.parse(raw).__passwords).toMatch(/^[0-9a-f]{32}:[0-9a-f]{64}$/);
  });

  test("a tokens file from before fingerprints keeps its sessions", async () => {
    writeFileSync(tokensFile, JSON.stringify({ "legacy-session": later() }));
    const mod = await boot("alpha");
    expect(await restored(mod, "legacy-session")).toBeDefined();
    const raw = await written((text) => text.includes("__passwords"));
    expect(JSON.parse(raw).__passwords).toBeString();
  });

  test("the generated one-off password mode keeps sessions across restarts as before", async () => {
    const first = await boot(undefined);
    first.tokenStore.set("dev-session", later());
    await written((raw) => raw.includes(hashed("dev-session")));

    const second = await boot(undefined);
    expect(await restored(second, "dev-session")).toBeDefined();
  });
});
