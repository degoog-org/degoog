import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

let dir: string;
let previousDataDir: string | undefined;
let previousSettingsFile: string | undefined;

const CORRUPT = '{"settings": {"proxy": "on"';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-corrupt-"));
  previousDataDir = process.env["DEGOOG_DATA_DIR"];
  previousSettingsFile = process.env["DEGOOG_SERVER_SETTINGS_FILE"];
  process.env["DEGOOG_DATA_DIR"] = dir;
  process.env["DEGOOG_SERVER_SETTINGS_FILE"] = join(dir, "server-settings.json");
});

afterEach(() => {
  if (previousDataDir === undefined) delete process.env["DEGOOG_DATA_DIR"];
  else process.env["DEGOOG_DATA_DIR"] = previousDataDir;
  if (previousSettingsFile === undefined)
    delete process.env["DEGOOG_SERVER_SETTINGS_FILE"];
  else process.env["DEGOOG_SERVER_SETTINGS_FILE"] = previousSettingsFile;
});

const quarantined = async (base: string): Promise<string[]> =>
  (await readdir(dir)).filter((name) => name.startsWith(`${base}.corrupt-`));

describe("a json file that fails to parse is never overwritten", () => {
  test("the unparseable bytes are kept, not replaced by defaults", async () => {
    const { readJsonOrQuarantine } = await import(
      "../../../src/server/utils/storage/read-json"
    );
    const path = join(dir, "thing.json");
    await writeFile(path, CORRUPT, "utf-8");

    expect(await readJsonOrQuarantine("test", path)).toBeNull();

    const kept = await quarantined("thing.json");
    expect(kept).toHaveLength(1);
    expect(await readFile(join(dir, kept[0]), "utf-8")).toBe(CORRUPT);
  });

  test("a missing file is not quarantined, it is just missing", async () => {
    const { readJsonOrQuarantine } = await import(
      "../../../src/server/utils/storage/read-json"
    );
    expect(await readJsonOrQuarantine("test", join(dir, "absent.json"))).toBeNull();
    expect(await quarantined("absent.json")).toEqual([]);
  });

  test("a read failure that is not ENOENT is raised, not treated as absent", async () => {
    const { readJsonOrQuarantine } = await import(
      "../../../src/server/utils/storage/read-json"
    );
    const path = join(dir, "adirectory.json");
    await mkdir(path);
    expect(readJsonOrQuarantine("test", path)).rejects.toThrow();
  });
});

describe("server-settings survives a corrupt file", () => {
  test("the old instanceId and settings are recoverable afterwards", async () => {
    const path = join(dir, "server-settings.json");
    const original = {
      wizard: true,
      instanceId: "the-original-instance-id",
      settings: { outgoingTransport: "curl" },
    };
    await writeFile(path, `${JSON.stringify(original)} trailing junk`, "utf-8");

    const mod = await import("../../../src/server/utils/settings/server-settings");
    mod.clearServerSettingsCache();
    const settings = await mod.readServerSettings();

    expect(settings.instanceId).toBe(original.instanceId);

    const kept = await quarantined("server-settings.json");
    expect(kept).toHaveLength(1);
    const rescued = await readFile(join(dir, kept[0]), "utf-8");
    expect(rescued).toContain("the-original-instance-id");
    expect(rescued).toContain("outgoingTransport");

    mod.clearServerSettingsCache();
    expect(await mod.getInstanceId()).toBe(original.instanceId);
  });

  test("garbage with no recoverable instanceId gets a fresh one", async () => {
    await writeFile(join(dir, "server-settings.json"), CORRUPT, "utf-8");
    const mod = await import("../../../src/server/utils/settings/server-settings");
    mod.clearServerSettingsCache();
    const settings = await mod.readServerSettings();

    expect(settings.instanceId).toMatch(/^[0-9a-f]{32}$/);
    expect(await quarantined("server-settings.json")).toHaveLength(1);
  });

  test.each(["null", "[]", '"a string"', "42"])(
    "valid JSON that is not an object (%s) is moved aside, not overwritten",
    async (body) => {
      await writeFile(join(dir, "server-settings.json"), body, "utf-8");
      const mod = await import("../../../src/server/utils/settings/server-settings");
      mod.clearServerSettingsCache();

      expect(await mod.didServerSettingsLoadFail()).toBe(true);
      const kept = await quarantined("server-settings.json");
      expect(kept).toHaveLength(1);
      expect(await readFile(join(dir, kept[0]), "utf-8")).toBe(body);
    },
  );
});

describe("a corrupt server-settings.json fails closed", () => {
  const guardStatus = async (): Promise<number> => {
    const { Hono } = await import("hono");
    const { guardApiKey } = await import("../../../src/server/utils/security/api-key-guard");
    const app = new Hono();
    app.get("/x", async (c) => (await guardApiKey(c, "apiKeySearchEnabled")) ?? c.text("ok"));
    return (await app.request("http://localhost/x")).status;
  };

  test("search is refused, across restarts, until an admin saves settings", async () => {
    await writeFile(join(dir, "server-settings.json"), CORRUPT, "utf-8");
    const mod = await import("../../../src/server/utils/settings/server-settings");
    const { settingsLock } = await import("../../../src/server/utils/settings/settings-write");
    mod.clearServerSettingsCache();

    expect(await mod.didServerSettingsLoadFail()).toBe(true);
    expect(await guardStatus()).toBe(401);

    mod.clearServerSettingsCache();
    expect(await mod.didServerSettingsLoadFail()).toBe(true);
    expect(await guardStatus()).toBe(401);

    await mod.updateInstanceSettings({ apiSecretKey: "internal-boot-write" });
    mod.clearServerSettingsCache();
    expect(await mod.didServerSettingsLoadFail()).toBe(true);

    await settingsLock(() => mod.updateInstanceSettings({ rateLimitEnabled: true }));
    expect(await mod.didServerSettingsLoadFail()).toBe(false);
    expect(await guardStatus()).toBe(200);

    mod.clearServerSettingsCache();
    expect(await mod.didServerSettingsLoadFail()).toBe(false);
    expect((await mod.getInstanceSettings()).rateLimitEnabled).toBe(true);
  });

  test("any admin save lifts the hold, the language included", async () => {
    await writeFile(join(dir, "server-settings.json"), CORRUPT, "utf-8");
    const mod = await import("../../../src/server/utils/settings/server-settings");
    const { applySettingsBatch } = await import("../../../src/server/utils/settings/settings-write");
    mod.clearServerSettingsCache();
    expect(await guardStatus()).toBe(401);

    await applySettingsBatch({ instanceLanguage: "it" });
    expect((await mod.getInstanceSettings()).instanceLanguage).toBe("it");
    expect(await guardStatus()).toBe(200);
  });

  test("a failed batch only puts back the keys it touched", async () => {
    const path = join(dir, "server-settings.json");
    const mod = await import("../../../src/server/utils/settings/server-settings");
    const { applySettingsBatch } = await import("../../../src/server/utils/settings/settings-write");
    mod.clearServerSettingsCache();
    await mod.updateInstanceSettings({ instanceLanguage: "de-DE" });

    const batch = applySettingsBatch({ instanceLanguage: "it", faviconShape: "circle" }, async () => {
      await mod.updateInstanceSettings({ engineTabsOrder: ["web"] });
      const onDisk = JSON.parse(await readFile(path, "utf-8"));
      onDisk.settings.fromAnotherReplica = "saved";
      await writeFile(path, JSON.stringify(onDisk), "utf-8");
      throw new Error("the list did not write");
    }, ["engineTabsOrder"]);

    await expect(batch).rejects.toThrow("the list did not write");
    expect((await mod.getInstanceSettings())).toEqual({
      instanceLanguage: "de-DE",
      fromAnotherReplica: "saved",
    });
  });

  test.each([CORRUPT, "null"])(
    "a write onto a file that broke after boot (%s) keeps its bytes and the policy in memory",
    async (body) => {
      const path = join(dir, "server-settings.json");
      const mod = await import("../../../src/server/utils/settings/server-settings");
      mod.clearServerSettingsCache();
      await mod.updateInstanceSettings({ apiKeySearchEnabled: true });
      await mod.readServerSettings();
      await writeFile(path, body, "utf-8");

      await mod.updateInstanceSettings({ instanceLanguage: "it" });

      const kept = await quarantined("server-settings.json");
      expect(kept).toHaveLength(1);
      expect(await readFile(join(dir, kept[0]), "utf-8")).toBe(body);
      mod.clearServerSettingsCache();
      expect(await mod.getInstanceSettings()).toEqual({
        apiKeySearchEnabled: true,
        instanceLanguage: "it",
      });
      expect(await mod.didServerSettingsLoadFail()).toBe(true);
    },
  );

  test.each([
    ["a recovery file", { wizard: false, instanceId: "fresh", settings: {}, corruptRecoveredAt: "2026-01-01" }, true],
    ["a file with no settings", {}, false],
  ] as const)("a warm replica keeps its settings when another one leaves %s", async (_name, onDisk, held) => {
    const mod = await import("../../../src/server/utils/settings/server-settings");
    mod.clearServerSettingsCache();
    await mod.updateInstanceSettings({ apiKeySearchEnabled: true });
    const { instanceId } = await mod.readServerSettings();
    await writeFile(join(dir, "server-settings.json"), JSON.stringify(onDisk), "utf-8");

    await mod.updateInstanceSettings({ instanceLanguage: "it" });

    mod.clearServerSettingsCache();
    const stored = await mod.readServerSettings();
    expect(stored.instanceId).toBe(instanceId);
    expect(stored.settings).toEqual({ apiKeySearchEnabled: true, instanceLanguage: "it" });
    expect(await mod.didServerSettingsLoadFail()).toBe(held);
  });

  test("a held replica keeps its settings when another one resets the file again", async () => {
    const path = join(dir, "server-settings.json");
    const mod = await import("../../../src/server/utils/settings/server-settings");
    const held = { wizard: false, instanceId: "mine", settings: { apiKeySearchEnabled: true }, corruptRecoveredAt: "2026-01-01" };
    await writeFile(path, JSON.stringify(held), "utf-8");
    mod.clearServerSettingsCache();
    await mod.readServerSettings();
    await writeFile(path, JSON.stringify({ wizard: false, instanceId: "fresh", settings: {}, corruptRecoveredAt: "2026-01-02" }), "utf-8");

    await mod.updateInstanceSettings({ instanceLanguage: "it" });

    const stored = await mod.readServerSettings();
    expect(stored.instanceId).toBe("mine");
    expect(stored.settings).toEqual({ apiKeySearchEnabled: true, instanceLanguage: "it" });
  });

  test("a first boot with no file at all is not treated as corrupt", async () => {
    const mod = await import("../../../src/server/utils/settings/server-settings");
    mod.clearServerSettingsCache();
    expect(await mod.didServerSettingsLoadFail()).toBe(false);
    expect(await guardStatus()).toBe(200);
  });
});

describe("the store catalogue survives a corrupt repos.json", () => {
  test("installed extensions are recoverable after a read and write cycle", async () => {
    const path = join(dir, "repos.json");
    const original = {
      repos: [{ url: "https://example.com/repo.git" }],
      installed: [{ installedAs: "my-engine" }],
    };
    await writeFile(path, `${JSON.stringify(original)},,,`, "utf-8");

    const store = await import("../../../src/server/extensions/store/persistence");
    const data = await store.readReposData();
    expect(data.installed).toEqual([]);

    await store.writeReposData(data);

    const kept = await quarantined("repos.json");
    expect(kept).toHaveLength(1);
    const rescued = await readFile(join(dir, kept[0]), "utf-8");
    expect(rescued).toContain("my-engine");
    expect(rescued).toContain("example.com/repo.git");
  });
});
