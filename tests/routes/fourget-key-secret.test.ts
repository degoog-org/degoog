import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionMeta } from "../../src/server/types/extension";
import { resetPhpProbe } from "../../src/server/extensions/compatibility-layer/fourget/php-runtime";
import { fourgetEngineId } from "../../src/server/extensions/compatibility-layer/fourget/paths";
import { getEngineMap } from "../../src/server/extensions/engines/catalog";
import { initEngines } from "../../src/server/extensions/engines/loader";
import { searchSingleEngine } from "../../src/server/search";
import { engineFingerprint } from "../../src/server/search/engine-selection";
import { initServerKey } from "../../src/server/utils/security/server-key";
import {
  clearPluginSettingsCache,
  getSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";

const ENV_KEYS = [
  "DEGOOG_DATA_DIR",
  "DEGOOG_ENGINES_DIR",
  "DEGOOG_FOURGET_DIR",
  "DEGOOG_PLUGIN_SETTINGS_FILE",
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_PHP_BIN",
  "DEGOOG_PUBLIC_INSTANCE",
  "DEGOOG_SETTINGS_PASSWORDS",
  "DEGOOG_DANGEROUSLY_NO_PASSWORD",
] as const;

const SCRAPER = "mojeek";
const KEY = "a-real-looking-key";
const NEW_KEY = "another-looking-key";
const WRONG_KEY = "a-wrong-looking-key";
const engineId = fourgetEngineId(SCRAPER);
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

const FAKE_PHP = `#!${process.execPath}
if (process.argv.includes("-r")) {
  const ext = ["sodium", "mbstring", "zlib"];
  console.log(JSON.stringify({ version: "8.3.0", major: 8, minor: 3, ext, disabled: "" }));
  process.exit(0);
}
for await (const line of console) {
  const { action, apiKeys } = JSON.parse(line);
  if (apiKeys?.${SCRAPER} === "${WRONG_KEY}" && action !== "discover") {
    console.log(JSON.stringify({ ok: false, error: "wrong key" }));
    break;
  }
  const data = action === "discover"
    ? { engines: [{ code: "${SCRAPER}", types: ["web"], filters: {} }] }
    : { results: [{ title: apiKeys.${SCRAPER}, url: "http://127.0.0.1/", snippet: "", source: "" }], npt: null, related: [] };
  console.log(JSON.stringify({ ok: true, data }));
  break;
}
`;

let workDir = "";
let router: { request: (url: string, init?: RequestInit) => Response | Promise<Response> };

const listing = async (): Promise<string> =>
  (await router.request("http://localhost/api/extensions?type=engine")).text();

const shown = async (): Promise<ExtensionMeta> =>
  (JSON.parse(await listing()).engines as ExtensionMeta[]).find((e) => e.id === engineId)!;

const save = async (settings: Record<string, unknown>): Promise<Response> =>
  router.request(`http://localhost/api/extensions/${engineId}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });

const keyInUse = async (): Promise<string> =>
  (await getEngineMap()[engineId].executeSearch("cats"))[0].title;

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "degoog-4get-key-"));
  const php = join(workDir, "php");
  process.env.DEGOOG_DATA_DIR = workDir;
  process.env.DEGOOG_ENGINES_DIR = join(workDir, "engines");
  process.env.DEGOOG_FOURGET_DIR = join(workDir, "fourget");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(workDir, "plugin-settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(workDir, "server-settings.json");
  process.env.DEGOOG_PHP_BIN = php;
  process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD = "true";
  delete process.env.DEGOOG_PUBLIC_INSTANCE;
  delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  clearPluginSettingsCache();
  clearServerSettingsCache();
  resetPhpProbe();
  await mkdir(join(workDir, "engines"), { recursive: true });
  await mkdir(join(workDir, "fourget", "scraper"), { recursive: true });
  await Bun.write(join(workDir, "fourget", "scraper", `${SCRAPER}.php`), "<?php");
  await Bun.write(php, FAKE_PHP);
  await chmod(php, 0o755);
  await updateInstanceSettings({ fourgetCompatEnabled: "true" });
  await initServerKey();
  await initEngines(true);
  router = (await import("../../src/server/routes/extensions/extensions")).default;
});

afterAll(async () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  clearPluginSettingsCache();
  clearServerSettingsCache();
  resetPhpProbe();
  await rm(workDir, { recursive: true, force: true });
});

describe("the api key of a 4get engine", () => {
  test("is saved for the engine and never comes back from the settings route", async () => {
    expect((await save({ apiKey: KEY })).status).toBe(200);

    expect(await listing()).not.toContain(KEY);
    expect((await shown()).settings.apiKey).toBe("__SET__");
    expect(await keyInUse()).toBe(KEY);
  });

  test("survives saving the form as it was shown", async () => {
    await save({ apiKey: KEY });
    expect((await save({ ...(await shown()).settings, score: "2" })).status).toBe(200);

    expect(await getSettings(engineId)).toMatchObject({ apiKey: KEY, score: "2" });
    expect(await keyInUse()).toBe(KEY);
  });

  test("can still be replaced and taken out", async () => {
    await save({ apiKey: KEY });
    await save({ apiKey: NEW_KEY });
    expect(await keyInUse()).toBe(NEW_KEY);

    await save({ apiKey: "" });
    expect((await shown()).settings.apiKey).toBe("");
    expect((await getSettings(engineId)).apiKey).toBe("");
  });

  test("a new key is tried even when the old one left a failure behind", async () => {
    await save({ apiKey: WRONG_KEY });
    expect((await searchSingleEngine(engineId, "dogs")).results).toEqual([]);
    expect((await searchSingleEngine(engineId, "dogs")).cached).toBe(true);

    await save({ apiKey: KEY });
    const run = await searchSingleEngine(engineId, "dogs");
    expect(run.cached).toBeUndefined();
    expect(run.results[0]?.title).toBe(KEY);
    expect(await engineFingerprint(engineId)).not.toContain(KEY);
  });

  test("no field an engine ships with hides its text but sends its value", async () => {
    const fields = (JSON.parse(await listing()).engines as ExtensionMeta[]).flatMap((e) => e.settingsSchema);
    const passwords = fields.filter((field) => field.type === "password");
    expect(passwords.length).toBeGreaterThan(0);
    expect(passwords.filter((field) => !field.secret)).toEqual([]);
  });
});
