import { describe, test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { clearServerSettingsCache } from "../../src/server/utils/settings/server-settings";
import { initEngines, listEngineIds } from "../../src/server/extensions/engines/loader";
import { clearTypeCache } from "../../src/server/extensions/engines/search-types";
import { setSettings } from "../../src/server/utils/settings/plugin-settings";
import {
  engineFingerprint,
  selectActiveEngines,
} from "../../src/server/search/engine-selection";
import {
  isCacheable,
  runKey,
  runTtl,
} from "../../src/server/search/engine-cache";
import { SHORT_TTL_MS, TTL_MS } from "../../src/server/utils/cache/cache";
import { ImgNsfw } from "../../src/server/types/search";
import { DEGOOG_ENGINE_NAME } from "../../src/shared/search-types";

const ENGINE_CACHE = join(import.meta.dir, "../../src/server/search/engine-cache.ts");

const withTempEngineEnv = async <T>(
  fn: () => Promise<T>,
  extra: Record<string, string> = {},
): Promise<T> => {
  const dir = mkdtempSync(join(tmpdir(), "degoog-engine-score-"));
  const enginesDir = join(dir, "engines");
  const settingsFile = join(dir, "plugin-settings.json");
  const serverSettingsFile = join(dir, "server-settings.json");
  const prev = {
    dataDir: process.env.DEGOOG_DATA_DIR,
    enginesDir: process.env.DEGOOG_ENGINES_DIR,
    settingsFile: process.env.DEGOOG_PLUGIN_SETTINGS_FILE,
    serverSettingsFile: process.env.DEGOOG_SERVER_SETTINGS_FILE,
  };

  process.env.DEGOOG_DATA_DIR = dir;
  process.env.DEGOOG_ENGINES_DIR = enginesDir;
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = settingsFile;
  process.env.DEGOOG_SERVER_SETTINGS_FILE = serverSettingsFile;

  clearServerSettingsCache();
  clearTypeCache();

  mkdirSync(enginesDir, { recursive: true });
  writeFileSync(serverSettingsFile, JSON.stringify({ degoogIndexerEnabled: false }));
  writeFileSync(settingsFile, "{}");

  const engineSource = (name: string) => `
    export const type = "images";
    export default class ${name.replace(/[^A-Za-z0-9]/g, "")}Engine {
      name = ${JSON.stringify(name)};
      async executeSearch() { return []; }
    }
  `;

  mkdirSync(join(enginesDir, "alpha-images"), { recursive: true });
  mkdirSync(join(enginesDir, "beta-images"), { recursive: true });
  writeFileSync(join(enginesDir, "alpha-images", "index.js"), engineSource("Alpha Images"));
  writeFileSync(join(enginesDir, "beta-images", "index.js"), engineSource("Beta Images"));
  for (const [folder, source] of Object.entries(extra)) {
    mkdirSync(join(enginesDir, folder), { recursive: true });
    writeFileSync(join(enginesDir, folder, "index.js"), source);
  }

  try {
    return await fn();
  } finally {
    if (prev.dataDir === undefined) delete process.env.DEGOOG_DATA_DIR;
    else process.env.DEGOOG_DATA_DIR = prev.dataDir;
    if (prev.enginesDir === undefined) delete process.env.DEGOOG_ENGINES_DIR;
    else process.env.DEGOOG_ENGINES_DIR = prev.enginesDir;
    if (prev.settingsFile === undefined) delete process.env.DEGOOG_PLUGIN_SETTINGS_FILE;
    else process.env.DEGOOG_PLUGIN_SETTINGS_FILE = prev.settingsFile;
    if (prev.serverSettingsFile === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
    else process.env.DEGOOG_SERVER_SETTINGS_FILE = prev.serverSettingsFile;
    clearServerSettingsCache();
    clearTypeCache();
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("engine scoring outside web search", () => {
  test("selectActiveEngines applies stored scores for image engines", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const ids = listEngineIds().filter((id) => id.includes("images"));
      const alpha = ids.find((id) => id.includes("alpha-images"));
      const beta = ids.find((id) => id.includes("beta-images"));
      expect(alpha).toBeTruthy();
      expect(beta).toBeTruthy();

      await setSettings(alpha!, { score: "4" });
      await setSettings(beta!, { score: "2" });

      const active = await selectActiveEngines("images", {
        [alpha!]: true,
        [beta!]: true,
      });

      expect(active.map((e) => [e.id, e.score])).toEqual([
        [alpha!, 4],
        [beta!, 2],
      ]);
    });
  });

  test("an engine's score resolves the same on every tab", async () => {
    const dual = `
      export const type = ["web", "images"];
      export default class DualEngine {
        name = "Dual";
        async executeSearch() { return []; }
      }
    `;
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const id = listEngineIds().find((e) => e.includes("dual"));
      expect(id).toBeTruthy();

      for (const [stored, expected] of [
        [undefined, 1],
        ["1", 1],
        ["2.5", 2.5],
        ["0", 0.1],
        ["-3", 0.1],
        ["nope", 1],
      ] as const) {
        await setSettings(id!, stored === undefined ? {} : { score: stored });
        const web = await selectActiveEngines("web", { [id!]: true });
        const images = await selectActiveEngines("images", { [id!]: true });
        expect(web.map((e) => e.score)).toEqual([expected]);
        expect(images.map((e) => e.score)).toEqual([expected]);
      }
    }, { "dual-engine": dual });
  });

  test("engines missing required config are skipped on every tab", async () => {
    const keyed = `
      export const type = ["web", "images"];
      export default class KeyedEngine {
        name = "Keyed";
        settingsSchema = [{ key: "apiKey", label: "API key", type: "password", required: true }];
        async executeSearch() { return []; }
      }
    `;
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const id = listEngineIds().find((e) => e.includes("keyed"));
      expect(id).toBeTruthy();

      expect(await selectActiveEngines("web", { [id!]: true })).toEqual([]);
      expect(await selectActiveEngines("images", { [id!]: true })).toEqual([]);

      await setSettings(id!, { apiKey: "secret" });
      expect((await selectActiveEngines("web", { [id!]: true })).map((e) => e.id)).toEqual([id!]);
      expect((await selectActiveEngines("images", { [id!]: true })).map((e) => e.id)).toEqual([id!]);
    }, { "keyed-engine": keyed });
  });

  test("engine fingerprint changes when that engine's score changes", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const alpha = listEngineIds().find((id) => id.includes("alpha-images"));
      expect(alpha).toBeTruthy();

      await setSettings(alpha!, { score: "2" });
      const first = await engineFingerprint(alpha!);

      await setSettings(alpha!, { score: "5" });
      const second = await engineFingerprint(alpha!);

      expect(first).not.toBe(second);
      expect(second).toContain('"score":"5"');
    });
  });

  test("engine fingerprint ignores other engines' settings", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const ids = listEngineIds().filter((id) => id.includes("images"));
      const alpha = ids.find((id) => id.includes("alpha-images"));
      const beta = ids.find((id) => id.includes("beta-images"));

      await setSettings(alpha!, { score: "2" });
      const before = await engineFingerprint(alpha!);

      await setSettings(beta!, { score: "9" });
      const after = await engineFingerprint(alpha!);

      expect(after).toBe(before);
    });
  });
});

describe("per engine cache keys", () => {
  const scope = {
    query: "cats",
    type: "images" as const,
    page: 1,
    timeFilter: "any" as const,
  };

  test("a key belongs to a single engine", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const ids = listEngineIds().filter((id) => id.includes("images"));
      const alpha = ids.find((id) => id.includes("alpha-images"));
      const beta = ids.find((id) => id.includes("beta-images"));

      expect(await runKey(alpha!, scope)).not.toBe(await runKey(beta!, scope));
      expect(await runKey(alpha!, scope)).toStartWith(`${alpha}|cats|images|1|any`);
    });
  });

  test("an engine key survives another engine's settings change", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const ids = listEngineIds().filter((id) => id.includes("images"));
      const alpha = ids.find((id) => id.includes("alpha-images"));
      const beta = ids.find((id) => id.includes("beta-images"));

      const before = await runKey(alpha!, scope);
      await setSettings(beta!, { score: "9", timeoutMs: "30000" });
      expect(await runKey(alpha!, scope)).toBe(before);
    });
  });

  test("differs when only imgNsfw differs", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const alpha = listEngineIds().find((id) => id.includes("alpha-images"));

      const safe = await runKey(alpha!, {
        ...scope,
        imageFilter: { nsfw: ImgNsfw.OFF },
      });
      const nsfw = await runKey(alpha!, {
        ...scope,
        imageFilter: { nsfw: ImgNsfw.ON },
      });
      expect(safe).not.toBe(nsfw);
    });
  });

  test("a region only ever appends to the key, so keys without one stay as they were", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const alpha = listEngineIds().find((id) => id.includes("alpha-images"));

      const plain = await runKey(alpha!, scope);
      expect(await runKey(alpha!, { ...scope, region: "" })).toBe(plain);
      expect(plain).not.toContain("region");

      const gb = await runKey(alpha!, { ...scope, region: "GB" });
      const us = await runKey(alpha!, { ...scope, region: "US" });
      expect(gb).toBe(`${plain}|region=GB`);
      expect(gb).not.toBe(us);
    });
  });

  test("stays stable when imageFilter is absent", async () => {
    await withTempEngineEnv(async () => {
      await initEngines(true);
      const alpha = listEngineIds().find((id) => id.includes("alpha-images"));

      expect(await runKey(alpha!, scope)).toBe(await runKey(alpha!, scope));
    });
  });
});

describe("per engine cache policy", () => {
  test("a healthy run keeps the long ttl, a failed or empty one backs off", () => {
    const timing = (status?: string, resultCount = 3) => ({
      name: "e",
      time: 1,
      resultCount,
      status,
    });

    expect(runTtl(timing("ok"))).toBe(TTL_MS);
    expect(runTtl(timing(undefined))).toBe(TTL_MS);
    expect(runTtl(timing("timeout"))).toBe(SHORT_TTL_MS);
    expect(runTtl(timing("blocked"))).toBe(SHORT_TTL_MS);
    expect(runTtl(timing("ok", 0))).toBe(SHORT_TTL_MS);
    expect(runTtl(timing(undefined, 0))).toBe(SHORT_TTL_MS);
  });

  test("the back off never outlives a healthy run", async () => {
    const script = `import { runTtl } from ${JSON.stringify(ENGINE_CACHE)};
console.log(JSON.stringify([
  runTtl({ name: "e", time: 1, resultCount: 0, status: "ok" }),
  runTtl({ name: "e", time: 1, resultCount: 0, status: "timeout" }),
  runTtl({ name: "e", time: 1, resultCount: 3, status: "ok" }),
]));`;
    const proc = Bun.spawn(["bun", "-e", script], {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        LOG_LEVEL: "",
        DEGOOG_CACHE_TTL_MS: "30000",
        DEGOOG_CACHE_SHORT_TTL_MS: "120000",
      },
    });
    const out = await new Response(proc.stdout).text();
    await proc.exited;

    expect(JSON.parse(out.trim().split("\n").pop() ?? "[]")).toEqual([30000, 30000, 30000]);
  });

  test("the local index engine is never cached", () => {
    expect(isCacheable(DEGOOG_ENGINE_NAME)).toBe(false);
    expect(isCacheable("Alpha Images")).toBe(true);
  });
});
