import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";

const SETTINGS_MOD = "../../../src/server/utils/settings/plugin-settings";

const settingsReal = { ...(await import(SETTINGS_MOD)) };

let safeToLog: (err: unknown) => Promise<unknown>;

beforeAll(async () => {
  mock.module(SETTINGS_MOD, () => ({
    ...settingsReal,
    getAllSettings: async () => {
      throw new Error("no settings today");
    },
  }));
  ({ safeToLog } = await import("../../../src/server/extensions/known-secrets"));
});

afterAll(() => {
  mock.module(SETTINGS_MOD, () => settingsReal);
});

describe("logging an error while the saved secrets can't be read", () => {
  test("names the error, says why the rest is missing and keeps its message out", async () => {
    const shown = [
      await safeToLog(new TypeError("failed for ?key=a-saved-key")),
      await safeToLog(new DOMException("failed for ?key=a-saved-key", "TimeoutError")),
      await safeToLog("failed for ?key=a-saved-key"),
    ].map(String);

    expect(shown[0]).toStartWith("TypeError");
    expect(shown[1]).toStartWith("TimeoutError");
    expect(shown[2]).toStartWith("string");
    for (const text of shown) {
      expect(text).toContain("secrets could not be read");
      expect(text).not.toContain("a-saved-key");
    }
  });
});
