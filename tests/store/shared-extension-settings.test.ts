import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  installItem,
  uninstallItem,
  updateAllItems,
  updateItem,
} from "../../src/server/extensions/store/item-lifecycle";
import { getExtensionMetaGroups } from "../../src/server/extensions/resolve";
import { getEngineMap } from "../../src/server/extensions/engines/catalog";
import { getTransport } from "../../src/server/extensions/transports/registry";
import { warnSharedIdClashes } from "../../src/server/extensions/shared-ids";
import { safeToLog } from "../../src/server/extensions/known-secrets";
import router from "../../src/server/routes/extensions/extensions";
import { ExtensionStoreType, type ExtensionMeta } from "../../src/server/types/extension";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import { clearServerSettingsCache } from "../../src/server/utils/settings/server-settings";
import { logger } from "../../src/server/utils/logger";

const { Autocomplete, Engine, Plugin, Transport } = ExtensionStoreType;

const URL_FIELD = { key: "url", label: "URL", type: "url" };
const TOKEN_FIELD = { key: "token", label: "Token", type: "password", secret: true };

const savedEnv: Record<string, string | undefined> = {};
const ENV_KEYS = ["DEGOOG_DATA_DIR", "DEGOOG_DANGEROUSLY_NO_PASSWORD"];

let dataDir = "";
let runs = 0;
let repo = "";
let prefix = "";

type Item = { path: string; name: string; version: string; dependencies?: string[] };
type Manifest = { plugins: Item[]; engines: Item[]; transports: Item[]; autocomplete?: Item[] };
type Reading = Record<string, unknown> | null;

const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(join(dataDir, file), "utf-8")) as T;

const stored = (id: string): Record<string, unknown> | undefined =>
  existsSync(join(dataDir, "plugin-settings.json"))
    ? readJson<Record<string, Record<string, unknown>>>("plugin-settings.json")[id]
    : undefined;

const installedPaths = (): string[] =>
  readJson<{ installed: { itemPath: string }[] }>("repos.json")
    .installed.map((i) => i.itemPath)
    .sort();

const dep = (path: string): string => `${repo}/${path}`;

const publish = (
  path: string,
  source: string,
  extra: Partial<Item> = {},
  entryFile = "index.js",
): void => {
  const repoDir = join(dataDir, "store", "made-up");
  const file = join(repoDir, "package.json");
  const pkg: Manifest = existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf-8")) as Manifest)
    : { plugins: [], engines: [], transports: [] };
  const bucket = (pkg[path.split("/")[0] as keyof Manifest] ??= []);
  const entry = { path, name: path.split("/")[1], version: "1.0.0", ...extra };
  const at = bucket.findIndex((item) => item.path === path);
  if (at === -1) bucket.push(entry);
  else bucket[at] = entry;
  mkdirSync(join(repoDir, path), { recursive: true });
  writeFileSync(join(repoDir, path, entryFile), source);
  writeFileSync(file, JSON.stringify(pkg));
};

const manifestSource = (id: string, fields: object[]): string =>
  `export const plugin = { id: "${id}", name: "${id}", settingsSchema: ${JSON.stringify(fields)} };\n`;

const engineSource = (own: object[], shared = ""): string =>
  `${shared}export default class Made { name = "Made"; settingsSchema = ${JSON.stringify(own)};
  seen = null; configure(s) { this.seen = s; } async executeSearch() { return []; } }\n`;

const slotSource = (shared = ""): string =>
  `${shared}export const slot = { name: "Made slot", position: "above-results", settingsSchema: [],
  trigger: () => false, execute: async () => ({ html: "" }) };\n`;

const transportSource = (shared = ""): string =>
  `${shared}export default { name: "made", settingsSchema: [{ key: "limit", label: "Limit", type: "text" }],
  seen: null, configure(s) { this.seen = s; }, available: () => true, fetch: (u, o) => fetch(u, o) };\n`;

const install = (path: string) => {
  const type = {
    plugins: Plugin,
    engines: Engine,
    transports: Transport,
    autocomplete: Autocomplete,
  }[path.split("/")[0] as keyof Manifest];
  return {
    add: () => installItem(repo, path, type),
    update: () => updateItem(repo, path, type),
    remove: () => uninstallItem(repo, path, type),
  };
};

const engineId = (name: string): string => `${prefix}-${name}-engine`;
const transportId = (name: string): string => `${prefix}-${name}-transport`;

const card = async (id: string): Promise<ExtensionMeta> => {
  const groups = await getExtensionMetaGroups(undefined, true);
  const found = Object.values(groups)
    .flat()
    .find((meta) => meta.id === id);
  if (!found) throw new Error(`no card for ${id}`);
  return found;
};

const keysOf = async (id: string): Promise<string[]> =>
  (await card(id)).settingsSchema.map((field) => field.key);

const save = async (id: string, body: Record<string, string>): Promise<void> => {
  const res = await router.request(`http://localhost/api/extensions/${id}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.status).toBe(200);
};

const engineSeen = (name: string): Reading =>
  (getEngineMap()[engineId(name)] as unknown as { seen: Reading }).seen;

const transportSeen = (name: string): Reading =>
  (getTransport(transportId(name)) as unknown as { seen: Reading }).seen;

const forgetCaches = (): void => {
  clearPluginSettingsCache();
  clearServerSettingsCache();
};

beforeAll(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD = "true";
});

afterAll(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(() => {
  runs += 1;
  dataDir = mkdtempSync(join(tmpdir(), "degoog-shared-"));
  process.env.DEGOOG_DATA_DIR = dataDir;
  repo = `https://example.com/made/run${runs}`;
  prefix = `made-run${runs}`;
  mkdirSync(join(dataDir, "store", "made-up"), { recursive: true });
  writeFileSync(
    join(dataDir, "repos.json"),
    JSON.stringify({
      repos: [{ url: repo, localPath: "made-up", addedAt: "", lastFetched: "", name: "Made up", description: "", error: null }],
      installed: [],
    }),
  );
  forgetCaches();
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
  forgetCaches();
});

describe("an engine whose shared fields have no plugin card", () => {
  test("keeps its saved secret masked when an update moves it into the manifest", async () => {
    publish("engines/mover", engineSource([URL_FIELD, TOKEN_FIELD]));
    await install("engines/mover").add();
    await save(engineId("mover"), { url: "http://old", token: "hunter2" });

    publish("engines/mover", engineSource([], manifestSource("mover-slot", [URL_FIELD, TOKEN_FIELD])), { version: "1.1.0" });
    await install("engines/mover").update();

    const shown = await card(engineId("mover"));
    expect(await keysOf(engineId("mover"))).toEqual(expect.arrayContaining(["url", "token"]));
    expect(shown.settings).toMatchObject({ url: "http://old", token: "__SET__" });
    expect(JSON.stringify(shown)).not.toContain("hunter2");

    publish("plugins/mover", slotSource(manifestSource("mover-slot", [])));
    await install("plugins/mover").add();

    const behindPlugin = await card(engineId("mover"));
    expect(await keysOf(engineId("mover"))).not.toContain("token");
    expect(JSON.stringify(behindPlugin)).not.toContain("hunter2");
  });

  test("saves the shared fields where a plugin would find them", async () => {
    publish("engines/solo", engineSource([{ key: "limit", label: "Limit", type: "text" }], manifestSource("solo-slot", [URL_FIELD, TOKEN_FIELD])));
    await install("engines/solo").add();
    await setSettings(engineId("solo"), { token: "from-before" });

    await save(engineId("solo"), { url: "http://new", token: "__SET__", limit: "5" });

    expect(stored("solo-slot")).toEqual({ url: "http://new", token: "from-before" });
    expect(stored(engineId("solo"))).toEqual({ token: "from-before", limit: "5" });
    expect(engineSeen("solo")).toMatchObject({ url: "http://new", token: "from-before", limit: "5" });

    await save(engineId("solo"), { disabled: "true" });
    expect(stored("solo-slot")).toEqual({ url: "http://new", token: "from-before" });
  });
});

describe("a secret that only one side calls secret", () => {
  const PLAIN_TOKEN = { key: "token", label: "Token", type: "password" };
  const own = (field: object): string => JSON.stringify([field]);

  test.each([
    ["engine", "the manifest", PLAIN_TOKEN, TOKEN_FIELD],
    ["engine", "the extension", TOKEN_FIELD, PLAIN_TOKEN],
    ["transport", "the manifest", PLAIN_TOKEN, TOKEN_FIELD],
    ["transport", "the extension", TOKEN_FIELD, PLAIN_TOKEN],
  ])("survives a save on the %s card when only %s says so", async (kind, _, mine, theirs) => {
    const manifest = manifestSource("guard-slot", [theirs]);
    const path = `${kind}s/guard`;
    publish(
      path,
      kind === "engine"
        ? engineSource([mine], manifest)
        : `${manifest}export default { name: "made", settingsSchema: ${own(mine)},
  configure() {}, available: () => true, fetch: (u, o) => fetch(u, o) };\n`,
    );
    await install(path).add();
    await setSettings("guard-slot", { token: "hunter2" });
    const id = kind === "engine" ? engineId("guard") : transportId("guard");

    const shown = await card(id);
    expect(shown.settings.token).toBe("__SET__");
    expect(JSON.stringify(shown)).not.toContain("hunter2");
    expect(shown.settingsSchema.find((f) => f.key === "token")?.secret).toBe(true);

    await save(id, { token: String(shown.settings.token) });

    expect(stored("guard-slot")).toEqual({ token: "hunter2" });
    expect((await card(id)).settings.token).toBe("__SET__");
  });
});

describe("a plugin card for a key only the other side calls secret", () => {
  const PLAIN_TOKEN = { key: "token", label: "Token", type: "password" };

  test.each(["engine", "transport"])("keeps the %s's token masked and saved", async (kind) => {
    const manifest = manifestSource("cover-slot", [PLAIN_TOKEN]);
    const path = `${kind}s/cover`;
    publish(
      path,
      kind === "engine"
        ? engineSource([TOKEN_FIELD], manifest)
        : `${manifest}export default { name: "made", settingsSchema: ${JSON.stringify([TOKEN_FIELD])},
  configure() {}, available: () => true, fetch: (u, o) => fetch(u, o) };\n`,
    );
    publish("plugins/cover", slotSource(manifestSource("cover-slot", [])));
    await install(path).add();
    await install("plugins/cover").add();
    await setSettings("cover-slot", { token: "hunter2" });

    const shown = await card("cover-slot");
    expect(shown.settings.token).toBe("__SET__");
    expect(JSON.stringify(shown)).not.toContain("hunter2");

    await save("cover-slot", { token: String(shown.settings.token) });

    expect(stored("cover-slot")).toMatchObject({ token: "hunter2" });
  });
});

describe("a toolkit plugin that shares settings", () => {
  const COLOUR_FIELD = { key: "colour", label: "Colour", type: "text" };
  const COMMAND = `command: { trigger: "kit", execute: () => "a" }`;

  const toolkit = (fields: object[], part: string, id?: string): string =>
    `import { extension } from "degoog";
export default extension({ ${id ? `id: "${id}", ` : ""}name: "Kit", settingsSchema: ${JSON.stringify(fields)}, ${part} });\n`;

  const commandId = (name: string): string => `${prefix}-${name}-command`;

  const pair = async (
    name: string,
    sharedId: string,
    fields: object[],
    part = COMMAND,
    id?: string,
  ): Promise<void> => {
    publish(`engines/${name}`, engineSource([], manifestSource(sharedId, [URL_FIELD, TOKEN_FIELD])));
    publish(`plugins/${name}`, toolkit(fields, part, id), {}, "index.jsx");
    await install(`engines/${name}`).add();
    await install(`plugins/${name}`).add();
  };

  test("without an id leaves the fields it does not declare on the engine card", async () => {
    await pair("bare", commandId("bare"), [COLOUR_FIELD]);

    expect(await keysOf(commandId("bare"))).toEqual(["colour"]);
    expect(await keysOf(engineId("bare"))).toEqual(expect.arrayContaining(["url", "token"]));

    await save(engineId("bare"), { url: "http://kit", token: "k1t" });

    expect(stored(commandId("bare"))).toEqual({ url: "http://kit", token: "k1t" });
    expect(engineSeen("bare")).toMatchObject({ url: "http://kit", token: "k1t" });
    expect((await card(engineId("bare"))).settings).toMatchObject({ url: "http://kit", token: "__SET__" });
  });

  test("splits the fields between the two cards", async () => {
    await pair("half", commandId("half"), [URL_FIELD]);
    await save(commandId("half"), { url: "http://plugin" });

    expect(await keysOf(engineId("half"))).toContain("token");
    expect(await keysOf(engineId("half"))).not.toContain("url");
    expect((await card(engineId("half"))).settings).not.toHaveProperty("url");

    await save(engineId("half"), { token: "h4lf" });

    expect(stored(commandId("half"))).toEqual({ url: "http://plugin", token: "h4lf" });
    expect(stored(engineId("half")) ?? {}).not.toHaveProperty("url");
    expect(stored(engineId("half")) ?? {}).not.toHaveProperty("token");
    expect(engineSeen("half")).toMatchObject({ url: "http://plugin", token: "h4lf" });
  });

  test("with an id shows the shared fields on its own card only", async () => {
    await pair("whole", "whole-kit", [COLOUR_FIELD], COMMAND, "whole-kit");

    expect(await keysOf("whole-kit")).toEqual(["colour", "url", "token"]);
    expect(await keysOf(engineId("whole"))).not.toContain("url");
    expect(await keysOf(engineId("whole"))).not.toContain("token");
  });

  test.each([
    ["an interceptor", "inter", `interceptor: { intercept: (query) => ({ query }) }`, "interceptor"],
    ["a tab", "tabbed", `tab: { executeSearch: async () => ({ results: [] }) }`, "tab"],
    ["routes", "routed", `routes: [{ method: "get", path: "/a", handler: () => "a" }]`, "command"],
  ])("with only %s keeps its field off the engine card", async (_, name, part, kind) => {
    const sharedId = kind === "interceptor" ? `interceptor-${prefix}-${name}` : `${prefix}-${name}-${kind}`;
    await pair(name, sharedId, [URL_FIELD], part);

    expect(await keysOf(sharedId)).toContain("url");
    expect(await keysOf(engineId(name))).not.toContain("url");
    expect(await keysOf(engineId(name))).toContain("token");
  });

  test("splits them on a transport card too", async () => {
    publish("transports/tube", transportSource(manifestSource(commandId("tube"), [URL_FIELD, TOKEN_FIELD])));
    publish("plugins/tube", toolkit([URL_FIELD], COMMAND), {}, "index.jsx");
    await install("transports/tube").add();
    await install("plugins/tube").add();
    await save(commandId("tube"), { url: "http://plugin" });

    expect(await keysOf(transportId("tube"))).toEqual(["limit", "token"]);

    await save(transportId("tube"), { token: "tub3", limit: "2" });

    expect(stored(commandId("tube"))).toEqual({ url: "http://plugin", token: "tub3" });
    expect(stored(transportId("tube"))).toEqual({ limit: "2" });
    expect(transportSeen("tube")).toEqual({ limit: "2", url: "http://plugin", token: "tub3" });
  });
});

describe("uninstalling one of two extensions that share settings", () => {
  const pair = async (): Promise<void> => {
    publish("engines/pair", engineSource([], manifestSource("pair-slot", [URL_FIELD])));
    publish("plugins/pair", slotSource(manifestSource("pair-slot", [URL_FIELD])));
    await install("engines/pair").add();
    await install("plugins/pair").add();
    await save("pair-slot", { url: "http://kept" });
  };

  test("keeps them for the engine, and the last one out removes them", async () => {
    await pair();
    expect(await keysOf(engineId("pair"))).not.toContain("url");

    await install("plugins/pair").remove();

    expect(stored("pair-slot")).toEqual({ url: "http://kept" });
    expect((await card(engineId("pair"))).settings.url).toBe("http://kept");

    await install("engines/pair").remove();

    expect(stored("pair-slot")).toBeUndefined();
  });

  test("keeps them for the plugin when the engine goes first", async () => {
    await pair();

    await install("engines/pair").remove();
    expect(stored("pair-slot")).toEqual({ url: "http://kept" });

    await install("plugins/pair").remove();
    expect(stored("pair-slot")).toBeUndefined();
  });

  test("leaves the original alone when a second plugin with its id goes", async () => {
    publish("plugins/original", slotSource(manifestSource("twin-slot", [URL_FIELD])));
    publish("plugins/copy", slotSource(manifestSource("twin-slot", [URL_FIELD])));
    await install("plugins/original").add();
    await save("twin-slot", { url: "http://mine" });
    const warn = spyOn(logger, "warn");

    await install("plugins/copy").add();
    expect(warn.mock.calls.map((c) => String(c[1])).join("\n")).toContain('the plugin id "twin-slot"');
    warn.mockRestore();

    await install("plugins/copy").remove();

    expect(stored("twin-slot")).toEqual({ url: "http://mine" });
  });

  test("leaves a transport alone when the one whose id it borrows is removed", async () => {
    publish("transports/lender", transportSource());
    publish("transports/borrower", transportSource(manifestSource(`${prefix}-lender-transport`, [URL_FIELD])));
    await install("transports/lender").add();
    await install("transports/borrower").add();
    await setSettings(transportId("borrower"), { limit: "5" });
    await setSettings(transportId("lender"), { url: "http://borrowed" });

    await install("transports/lender").remove();

    expect(stored(transportId("borrower"))).toEqual({ limit: "5" });
    expect(stored(transportId("lender"))).toEqual({ url: "http://borrowed" });

    await install("transports/borrower").remove();

    expect(stored(transportId("borrower"))).toBeUndefined();
    expect(stored(transportId("lender"))).toBeUndefined();
  });

  test("keeps an autocomplete's settings when an engine that borrows its id goes", async () => {
    const id = `${prefix}-sugg-autocomplete`;
    publish("autocomplete/sugg", `export default class S { name = "sugg"; async getSuggestions() { return []; } }\n`);
    publish("engines/sugg", engineSource([], manifestSource(id, [URL_FIELD])));
    await install("autocomplete/sugg").add();
    await install("engines/sugg").add();
    await setSettings(id, { url: "http://sugg" });

    await install("engines/sugg").remove();

    expect(stored(id)).toEqual({ url: "http://sugg" });

    await install("autocomplete/sugg").remove();

    expect(stored(id)).toBeUndefined();
  });

  test("never removes settings degoog keeps for itself", async () => {
    await setSettings("middleware", { settingsGate: "plugin:made-middleware" });
    publish("plugins/greedy", slotSource(manifestSource("middleware", [])));
    const warn = spyOn(logger, "warn");

    await install("plugins/greedy").add();
    expect(warn.mock.calls.map((c) => String(c[1])).join("\n")).toContain('the plugin id "middleware"');
    warn.mockRestore();
    await install("plugins/greedy").remove();

    expect(stored("middleware")).toEqual({ settingsGate: "plugin:made-middleware" });
  });

  test("says nothing about an engine and a plugin that belong together", async () => {
    await pair();
    const warn = spyOn(logger, "warn");

    await warnSharedIdClashes();

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("dependencies", () => {
  const grows = (version: string, dependencies: string[]): void =>
    publish("plugins/grows", slotSource(), { version, dependencies });

  beforeEach(() => {
    publish("plugins/helper", slotSource());
    publish("plugins/grows", slotSource());
  });

  test("an update installs the ones it newly declares and says which", async () => {
    await install("plugins/grows").add();
    grows("1.1.0", [dep("plugins/helper")]);

    expect(await install("plugins/grows").update()).toEqual({ added: ["helper"] });
    expect(installedPaths()).toEqual(["plugins/grows", "plugins/helper"]);
  });

  test("an update leaves alone one that was removed on purpose", async () => {
    grows("1.0.0", [dep("plugins/helper")]);
    expect(await install("plugins/grows").add()).toEqual({ added: ["helper"] });
    await install("plugins/helper").remove();
    grows("1.1.0", [dep("plugins/helper")]);

    expect(await install("plugins/grows").update()).toEqual({});
    expect(installedPaths()).toEqual(["plugins/grows"]);
  });

  test("one that cannot be installed is reported on install and on update, and tried again", async () => {
    grows("1.0.0", [dep("plugins/nowhere")]);
    expect(await install("plugins/grows").add()).toEqual({ missing: ["plugins/nowhere"] });
    grows("1.1.0", [dep("plugins/nowhere")]);
    expect(await install("plugins/grows").update()).toEqual({ missing: ["plugins/nowhere"] });

    publish("plugins/nowhere", slotSource());
    grows("1.2.0", [dep("plugins/nowhere")]);
    expect(await install("plugins/grows").update()).toEqual({ added: ["nowhere"] });
  });

  test("one written another way is still the one that was removed", async () => {
    grows("1.0.0", [dep("plugins/helper")]);
    await install("plugins/grows").add();
    await install("plugins/helper").remove();
    grows("1.1.0", [`${repo}.git/plugins/helper/`]);

    expect(await install("plugins/grows").update()).toEqual({});
    grows("1.2.0", [dep("plugins/helper")]);
    expect(await install("plugins/grows").update()).toEqual({});
    expect(installedPaths()).toEqual(["plugins/grows"]);
  });

  test("update all reports what it added and what it could not", async () => {
    await install("plugins/grows").add();
    grows("1.1.0", [dep("plugins/helper"), dep("plugins/nowhere")]);

    expect(await updateAllItems()).toEqual({
      updated: 1,
      failed: 0,
      added: ["helper"],
      missing: ["plugins/nowhere"],
    });
    expect(installedPaths()).toEqual(["plugins/grows", "plugins/helper"]);
  });
});

describe("a transport that exports a plugin manifest", () => {
  const shared = manifestSource("pipe-slot", [URL_FIELD, TOKEN_FIELD]);

  test("takes what is saved on the plugin card and keeps its own name", async () => {
    publish("transports/pipe", transportSource(shared));
    publish("plugins/pipe", slotSource(manifestSource("pipe-slot", [])));
    await install("transports/pipe").add();
    await setSettings(transportId("pipe"), { limit: "3" });
    await install("plugins/pipe").add();

    await save("pipe-slot", { url: "http://proxy", token: "t0ken" });

    expect(transportSeen("pipe")).toEqual({ limit: "3", url: "http://proxy", token: "t0ken" });
    expect(getTransport(transportId("pipe"))?.name).toBe(transportId("pipe"));
    expect(await keysOf(transportId("pipe"))).toEqual(["limit"]);

    await install("plugins/pipe").remove();

    expect(stored("pipe-slot")).toEqual({ url: "http://proxy", token: "t0ken" });
    const alone = await card(transportId("pipe"));
    expect(alone.settings).toMatchObject({ url: "http://proxy", token: "__SET__", limit: "3" });
  });

  test("can be set up from its own card without the plugin", async () => {
    publish("transports/pipe", transportSource(shared));
    await install("transports/pipe").add();

    await save(transportId("pipe"), { url: "http://alone", limit: "7" });

    expect(stored("pipe-slot")).toEqual({ url: "http://alone" });
    expect(transportSeen("pipe")).toEqual({ limit: "7", url: "http://alone" });
  });

  test("looks options up with what is saved on the plugin card", async () => {
    const region = { key: "region", label: "Region", type: "select", options: [], optionsFrom: {} };
    publish(
      "transports/pipe",
      `${shared}export default { name: "made", settingsSchema: ${JSON.stringify([region])},
  getFieldOptions: async (_, values) => ({ options: [], value: values.url + " " + values.token }),
  available: () => true, fetch: (u, o) => fetch(u, o) };\n`,
    );
    publish("plugins/pipe", slotSource(manifestSource("pipe-slot", [])));
    await install("transports/pipe").add();
    await install("plugins/pipe").add();
    await save("pipe-slot", { url: "http://proxy", token: "t0ken" });

    const answer = await router.request(
      `http://localhost/api/extensions/${transportId("pipe")}/options/region`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    );

    expect(await answer.json()).toMatchObject({ value: "http://proxy t0ken" });
  });

  test("hides every claiming transport's secrets from the log", async () => {
    const first = { key: "first", label: "First", type: "text", secret: true };
    const second = { key: "second", label: "Second", type: "text", secret: true };
    publish("transports/one", transportSource(manifestSource("Duo-Slot", [first])));
    publish("transports/two", transportSource(manifestSource("Duo-Slot", [second])));
    await install("transports/one").add();
    await install("transports/two").add();
    await setSettings("Duo-Slot", { first: "s3cret-one", second: "s3cret-two" });

    const logged = String(await safeToLog(new Error("failed with s3cret-one and s3cret-two")));

    expect(logged).not.toContain("s3cret-one");
    expect(logged).not.toContain("s3cret-two");
  });

  test("keeps a token out of the log when it cannot take the new settings", async () => {
    publish(
      "transports/brittle",
      `${manifestSource("brittle-slot", [TOKEN_FIELD])}export default { name: "made", settingsSchema: [],
  configure(s) { if (s.token) throw new Error("rejected " + s.token); },
  available: () => true, fetch: (u, o) => fetch(u, o) };\n`,
    );
    publish("plugins/brittle", slotSource(manifestSource("brittle-slot", [])));
    await install("transports/brittle").add();
    await install("plugins/brittle").add();
    const error = spyOn(logger, "error");

    await save("brittle-slot", { token: "s3cret-brittle" });

    const logged = error.mock.calls.map((call) => Bun.inspect(call)).join("\n");
    error.mockRestore();
    expect(logged).toContain("failed to reconfigure");
    expect(logged).not.toContain("s3cret-brittle");
  });

  test("a transport without a manifest is configured as before", async () => {
    publish("transports/plain", transportSource());
    await install("transports/plain").add();

    await save(transportId("plain"), { limit: "9" });

    expect(transportSeen("plain")).toEqual({ limit: "9" });
    expect(await keysOf(transportId("plain"))).toEqual(["limit"]);
  });
});
