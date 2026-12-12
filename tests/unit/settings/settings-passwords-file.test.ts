import { afterAll, afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { logger } from "../../../src/server/utils/logger";

const dir = mkdtempSync(join(tmpdir(), "degoog-passwords-file-"));
const KEYS = [
  "DEGOOG_SETTINGS_PASSWORDS",
  "DEGOOG_SETTINGS_PASSWORDS_FILE",
  "DEGOOG_SETTINGS_TOKENS_FILE",
] as const;
const saved = KEYS.map((key) => [key, process.env[key]] as const);
process.env.DEGOOG_SETTINGS_TOKENS_FILE = join(dir, "settings-tokens.json");

type TokensModule = typeof import("../../../src/server/utils/settings/settings-tokens");

let boots = 0;
let files = 0;

const _load = async (env: { inline?: string; file?: string }): Promise<TokensModule> => {
  if (env.inline === undefined) delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  else process.env.DEGOOG_SETTINGS_PASSWORDS = env.inline;
  if (env.file === undefined) delete process.env.DEGOOG_SETTINGS_PASSWORDS_FILE;
  else process.env.DEGOOG_SETTINGS_PASSWORDS_FILE = env.file;
  return (await import(
    `../../../src/server/utils/settings/settings-tokens.ts?passwords-file=${++boots}`
  )) as TokensModule;
};

const _secret = (contents: string): string => {
  const path = join(dir, `secret-${++files}`);
  writeFileSync(path, contents);
  return path;
};

afterEach(() => {
  delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  delete process.env.DEGOOG_SETTINGS_PASSWORDS_FILE;
});

afterAll(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});

describe("DEGOOG_SETTINGS_PASSWORDS_FILE", () => {
  test("reads the passwords from the file when the variable is unset", async () => {
    const mod = await _load({ file: _secret("hunter2\n") });
    expect(mod.explicitSettingsPasswords()).toEqual(["hunter2"]);
  });

  test("takes the same comma-separated list as the variable", async () => {
    const mod = await _load({ file: _secret(" alpha, beta ,,\n") });
    expect(mod.explicitSettingsPasswords()).toEqual(["alpha", "beta"]);
  });

  test("the variable wins when both are set", async () => {
    const mod = await _load({ inline: "from-env", file: _secret("from-file") });
    expect(mod.explicitSettingsPasswords()).toEqual(["from-env"]);
  });

  test("a blank variable does not hide the file", async () => {
    const mod = await _load({ inline: "  ", file: _secret("from-file") });
    expect(mod.explicitSettingsPasswords()).toEqual(["from-file"]);
  });

  test("a missing or empty file gives no passwords, so the generated password applies", async () => {
    const missing = await _load({ file: join(dir, "does-not-exist") });
    expect(missing.explicitSettingsPasswords()).toEqual([]);
    const empty = await _load({ file: _secret("\n") });
    expect(empty.explicitSettingsPasswords()).toEqual([]);
  });

  test("a failed read is not repeated on every call, and is logged once", async () => {
    const path = join(dir, "appears-later");
    const errors = spyOn(logger, "error").mockImplementation(() => {});
    try {
      const mod = await _load({ file: path });
      expect(mod.explicitSettingsPasswords()).toEqual([]);
      writeFileSync(path, "too-late");
      expect(mod.explicitSettingsPasswords()).toEqual([]);
      expect(mod.explicitSettingsPasswords()).toEqual([]);
      expect(errors).toHaveBeenCalledTimes(1);
    } finally {
      errors.mockRestore();
    }
  });

  test("with neither set there are no passwords, as before", async () => {
    const mod = await _load({});
    expect(mod.explicitSettingsPasswords()).toEqual([]);
  });
});
