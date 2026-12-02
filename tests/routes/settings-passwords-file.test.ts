import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Hono } from "hono";
import { isolateRouteEnv } from "../helpers/route-modules";

const PASSWORD = "mellon";
const secretDir = mkdtempSync(join(tmpdir(), "degoog-passwords-file-route-"));
const secretFile = join(secretDir, "settings_password");
// A token store a developer might point at from their own environment.
const developersTokens = join(secretDir, "developers-settings-tokens.json");
const savedTokensFile = process.env.DEGOOG_SETTINGS_TOKENS_FILE;

let app: Hono;
let auth: typeof import("../../src/server/routes/settings/settings-auth");
let restoreEnv = (): void => {};

beforeAll(async () => {
  writeFileSync(secretFile, `${PASSWORD}\n`);
  process.env.DEGOOG_SETTINGS_TOKENS_FILE = developersTokens;
  restoreEnv = isolateRouteEnv("degoog-passwords-file-route-", {
    DEGOOG_SETTINGS_PASSWORDS_FILE: secretFile,
  });
  auth = await import("../../src/server/routes/settings/settings-auth");
  app = new Hono();
  app.route("/", auth.default);
});

afterAll(() => {
  restoreEnv();
  expect(process.env.DEGOOG_SETTINGS_TOKENS_FILE).toBe(developersTokens);
  if (savedTokensFile === undefined) delete process.env.DEGOOG_SETTINGS_TOKENS_FILE;
  else process.env.DEGOOG_SETTINGS_TOKENS_FILE = savedTokensFile;
  rmSync(secretDir, { recursive: true, force: true });
});

const _login = async (password: string): Promise<{ status: number; token?: string }> => {
  const res = await app.request("http://localhost/api/settings/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as { token?: string };
  return { status: res.status, token: body.token };
};

describe("settings gate with DEGOOG_SETTINGS_PASSWORDS_FILE", () => {
  test("the password from the file is the settings password, not a generated one", () => {
    expect(auth.hasGeneratedDefaultSettingsPassword()).toBe(false);
    expect(auth.isPasswordRequired()).toBe(true);
  });

  test("logging in with the password from the file gives a working token", async () => {
    const { status, token } = await _login(PASSWORD);
    expect(status).toBe(200);
    expect(token).toBeString();
    expect(await auth.gandalf(token)).toBe(true);
    await Bun.sleep(300);
    expect(existsSync(developersTokens)).toBe(false);
  });

  test("a wrong password gets no token", async () => {
    const { token } = await _login("not-the-password");
    expect(token).toBeUndefined();
  });
});
