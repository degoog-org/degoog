import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { SettingValue } from "../../../src/server/utils/settings/plugin-settings";

const SETTINGS_MOD = "../../../src/server/utils/settings/plugin-settings";
const RESOLVE_MOD = "../../../src/server/extensions/resolve";

const settingsReal = { ...(await import(SETTINGS_MOD)) };
const resolveReal = { ...(await import(RESOLVE_MOD)) };

const KEY = "a-saved-key-1234";
const PROXY_PASSWORD = "proxy-password-1234";

let saved: Record<string, Record<string, SettingValue>> = {};
let schemas: Record<string, unknown> = {};
let loadFailed = false;
let safeToLog: (err: unknown) => Promise<unknown>;

beforeAll(async () => {
  mock.module(SETTINGS_MOD, () => ({
    ...settingsReal,
    getAllSettings: async () => saved,
    didSettingsLoadFail: () => loadFailed,
  }));
  mock.module(RESOLVE_MOD, () => ({
    ...resolveReal,
    resolveExtension: (id: string) => ({ plugin: { settingsSchema: schemas[id] } }),
  }));
  ({ safeToLog } = await import("../../../src/server/extensions/known-secrets"));
});

afterAll(() => {
  mock.module(SETTINGS_MOD, () => settingsReal);
  mock.module(RESOLVE_MOD, () => resolveReal);
});

beforeEach(() => {
  loadFailed = false;
  schemas = {};
  saved = {};
});

const logged = async (text: string): Promise<string> =>
  Bun.inspect(await safeToLog(new TypeError(text)));

describe("the saved secrets a logged error may hold", () => {
  test("a setting marked secret is hidden and the rest stays readable", async () => {
    saved = { good: { key: KEY, host: "not-secret-host" } };
    schemas = { good: [{ key: "key", secret: true }, { key: "host" }] };

    const text = await logged(`failed for not-secret-host?key=${KEY}`);
    expect(text).not.toContain(KEY);
    expect(text).toContain("not-secret-host");
  });

  for (const [how, schema] of Object.entries({
    "has an empty entry": [null],
    "is not a list": { key: "key", secret: true },
  })) {
    test(`an extension whose schema ${how} gets all its values hidden`, async () => {
      saved = {
        broken: { key: KEY, proxyOverrideUrls: `http://me:${PROXY_PASSWORD}@127.0.0.1:1` },
        good: { key: "another-key-5678" },
      };
      schemas = { broken: schema, good: [{ key: "key", secret: true }] };

      const text = await logged(`failed ${KEY} ${PROXY_PASSWORD} another-key-5678`);
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(PROXY_PASSWORD);
      expect(text).not.toContain("another-key-5678");
    });
  }

  test("only the error name is kept when the settings file did not load", async () => {
    loadFailed = true;
    const text = await logged(`failed for ?key=${KEY}`);
    expect(text).toContain("TypeError");
    expect(text).not.toContain(KEY);
  });
});
