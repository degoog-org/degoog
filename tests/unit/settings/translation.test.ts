import { describe, expect, test, afterAll, afterEach, beforeAll } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchField } from "../../../src/server/utils/extension-support/translation-circuit";
import { getLocale } from "../../../src/server/utils/net/hono";
import {
  clearServerSettingsCache,
  setInstanceSettings,
} from "../../../src/server/utils/settings/server-settings";
import { INSTANCE_LANGUAGES, LANGUAGE_COOKIE } from "../../../src/shared/settings/instance-language";

const mockCtx = (acceptLang?: string, cookie?: string) => {
  const headers = new Headers();
  if (acceptLang) headers.set("Accept-Language", acceptLang);
  if (cookie) headers.set("Cookie", cookie);
  return {
    req: { raw: { headers }, header: (name: string) => headers.get(name) ?? undefined },
  } as unknown as Parameters<typeof getLocale>[0];
};

describe("matchField", () => {
  const cases: [string, string, string[], string | null][] = [
    ["exact match wins", "en-US", ["en-US", "fr-FR"], "en-US"],
    ["regional tag falls back to the same base language", "en-GB", ["en-US", "fr-FR"], "en-US"],
    ["base tag falls back to a regional bundle", "en", ["en-US", "fr-FR"], "en-US"],
    ["no base match falls back to english", "de", ["en-US", "fr-FR"], "en-US"],
    ["english missing falls back to the first bundle", "en", ["it", "fr-FR"], "fr-FR"],
    ["english is preferred over bundle order", "en", ["it", "en-US"], "en-US"],
    ["same-base bundle beats english absence", "fr-CA", ["it", "fr-FR"], "fr-FR"],
    ["traditional script tag picks traditional chinese", "zh-Hant", ["en-US", "zh-CN", "zh-TW"], "zh-TW"],
    ["hong kong picks traditional chinese over the base bundle", "zh-HK", ["en", "zh", "zh-TW"], "zh-TW"],
    ["macau picks traditional chinese", "zh-Hant-MO", ["en-US", "zh-CN", "zh-TW"], "zh-TW"],
    ["singapore picks simplified chinese", "zh-SG", ["en-US", "zh-CN", "zh-TW"], "zh-CN"],
    ["simplified script wins over a traditional region", "zh-Hans-HK", ["en-US", "zh-CN", "zh-TW"], "zh-CN"],
    ["bare chinese picks simplified", "zh", ["en-US", "zh-TW", "zh-CN"], "zh-CN"],
    ["an empty bundle list has no match", "en", [], null],
  ];

  for (const [name, locale, bundles, expected] of cases) {
    test(name, () => {
      expect(matchField(locale, bundles)).toBe(expected);
    });
  }
});

describe("getLocale", () => {
  const savedFile = process.env.DEGOOG_SERVER_SETTINGS_FILE;
  const savedLocale = process.env.DEGOOG_I18N;
  let dir = "";

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "degoog-locale-"));
    process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
    delete process.env.DEGOOG_I18N;
    clearServerSettingsCache();
  });

  afterEach(async () => {
    delete process.env.DEGOOG_I18N;
    await setInstanceSettings({});
  });

  afterAll(async () => {
    if (savedFile !== undefined) process.env.DEGOOG_SERVER_SETTINGS_FILE = savedFile;
    else delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
    if (savedLocale !== undefined) process.env.DEGOOG_I18N = savedLocale;
    clearServerSettingsCache();
    await rm(dir, { recursive: true, force: true });
  });

  test("DEGOOG_I18N beats Accept-Language when nobody picked a language", async () => {
    process.env.DEGOOG_I18N = "fr";
    expect(await getLocale(mockCtx("en-US"))).toBe("fr");
  });

  test("trims DEGOOG_I18N whitespace", async () => {
    process.env.DEGOOG_I18N = "  fr  ";
    expect(await getLocale(mockCtx())).toBe("fr");
  });

  test("falls back to Accept-Language when nothing is configured", async () => {
    expect(await getLocale(mockCtx("en-GB,en;q=0.9"))).toBe("en-GB");
  });

  test('defaults to "en" when nothing is configured and no Accept-Language', async () => {
    expect(await getLocale(mockCtx())).toBe("en");
  });

  test("treats whitespace-only DEGOOG_I18N as unset", async () => {
    process.env.DEGOOG_I18N = "   ";
    expect(await getLocale(mockCtx("de"))).toBe("de");
  });

  test.each([
    ["*", "en"],
    ["C", "en"],
    ["en_US", "en-US"],
    ["fr;q=0.8", "fr"],
    ['"><script>', "en"],
  ])("never hands %s on as a language", async (sent, expected) => {
    expect(await getLocale(mockCtx(sent))).toBe(expected);
  });

  test("an unusable DEGOOG_I18N falls through to the browser", async () => {
    process.env.DEGOOG_I18N = "C.UTF-8";
    expect(await getLocale(mockCtx("de"))).toBe("de");
  });

  test("the instance language beats Accept-Language", async () => {
    await setInstanceSettings({ instanceLanguage: "it" });
    expect(await getLocale(mockCtx("de"))).toBe("it");
  });

  test("the instance language beats DEGOOG_I18N", async () => {
    await setInstanceSettings({ instanceLanguage: "it" });
    process.env.DEGOOG_I18N = "fr";
    expect(await getLocale(mockCtx("de"))).toBe("it");
  });

  test("the visitor's own language beats everything else", async () => {
    await setInstanceSettings({ instanceLanguage: "it" });
    process.env.DEGOOG_I18N = "fr";
    expect(await getLocale(mockCtx("de", `${LANGUAGE_COOKIE}=sv-SE`))).toBe("sv-SE");
  });

  test("a language cookie we do not ship is ignored", async () => {
    await setInstanceSettings({ instanceLanguage: "it" });
    expect(await getLocale(mockCtx("de", `${LANGUAGE_COOKIE}=%22%3E%3Cscript%3E`))).toBe("it");
  });

  test("an instance language we do not ship is ignored", async () => {
    await setInstanceSettings({ instanceLanguage: '"><script>' });
    expect(await getLocale(mockCtx("de"))).toBe("de");
  });
});

test("every bundled locale can be picked as the instance language", async () => {
  const files = await readdir(join(import.meta.dir, "../../../src/locales"));
  const bundled = files.filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  expect([...INSTANCE_LANGUAGES].sort()).toEqual(bundled.sort());
});
