import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { logger } from "../../src/server/utils/logger";

const NOBODY = "http://127.0.0.1:9/";
const WORDS = "zzyzxville";
const ENV_KEYS = [
  "DEGOOG_PLUGINS_DIR",
  "DEGOOG_AUTOCOMPLETE_DIR",
  "DEGOOG_PLUGIN_SETTINGS_FILE",
  "DEGOOG_SERVER_SETTINGS_FILE",
] as const;
const savedEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
);

const ASK = `const ask = (q) => fetch("${NOBODY}?q=" + encodeURIComponent(q));`;
const FILES: Record<string, string> = {
  "autocomplete/lost/index.js": `${ASK}
    export default class { name = "Lost words"; getSuggestions(q) { return ask(q); } }`,
  "plugins/lost/index.js": `${ASK}
    export default { name: "Lost", description: "", trigger: "lost", supportsNojs: true, execute: ask };
    export const slot = { id: "lost-slot", name: "Lost slot", description: "", position: "above-results", trigger: () => true, execute: ask };
    export const interceptor = { name: "Lost interceptor", description: "", intercept: ask };
    export const routes = [{ method: "get", path: "/go", handler: (req) => ask(new URL(req.url).searchParams.get("q")) }];
    export const searchResultTab = { id: "lost-tab", name: "Lost tab", executeSearch: ask };`,
};

let workDir = "";
let lines: string[] = [];
const spies = (["debug", "info", "warn", "error"] as const).map((level) =>
  spyOn(logger, level).mockImplementation((...said: unknown[]) => {
    lines.push(said.map((part) => Bun.inspect(part)).join(" "));
  }),
);

const said = (start: string): string[] =>
  lines.filter((line) => line.includes(start));

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "degoog-private-searches-"));
  process.env.DEGOOG_PLUGINS_DIR = join(workDir, "plugins");
  process.env.DEGOOG_AUTOCOMPLETE_DIR = join(workDir, "autocomplete");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(workDir, "settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(workDir, "server.json");
  for (const [path, code] of Object.entries(FILES)) {
    await mkdir(join(workDir, path, ".."), { recursive: true });
    await Bun.write(join(workDir, path), code);
  }
});

beforeEach(() => {
  lines = [];
});

afterAll(async () => {
  spies.forEach((spy) => spy.mockRestore());
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await rm(workDir, { recursive: true, force: true });
});

describe("an old extension that fails keeps the search out of the log", () => {
  const ways: [string, string, () => Promise<unknown>][] = [
    [
      "suggestions while typing",
      "Lost words failed",
      async () => {
        const { initAutocomplete, getSuggestionsFromProviders } =
          await import("../../src/server/extensions/autocomplete/registry");
        await initAutocomplete();
        await getSuggestionsFromProviders(WORDS);
      },
    ],
    [
      "a command",
      "command lost",
      async () => {
        const { initPlugins } =
          await import("../../src/server/extensions/commands/registry");
        const router = (
          await import("../../src/server/routes/extensions/commands")
        ).default;
        await initPlugins();
        await router.request(
          `/api/command?q=${encodeURIComponent(`!lost ${WORDS}`)}`,
        );
      },
    ],
    [
      "a route of a plugin",
      "Plugin route error",
      async () => {
        const { initPluginRoutes } =
          await import("../../src/server/extensions/plugin-routes/registry");
        const router = (
          await import("../../src/server/routes/extensions/plugin-routes")
        ).default;
        await initPluginRoutes();
        await router.request(`/api/plugin/lost/go?q=${WORDS}`);
      },
    ],
    [
      "a slot",
      "lost-slot skipped",
      async () => {
        const { initSlotPlugins } =
          await import("../../src/server/extensions/slots/registry");
        const { runSlotPlugins } =
          await import("../../src/server/extensions/slots/run");
        await initSlotPlugins();
        await runSlotPlugins(WORDS);
        await Bun.sleep(50);
      },
    ],
    [
      "a tab",
      "Lost tab tab failed",
      async () => {
        const { initSearchResultTabs, getSearchResultTabs } =
          await import("../../src/server/extensions/search-result-tabs/registry");
        const { handleTabSearch } =
          await import("../../src/server/search/tab-search");
        await initSearchResultTabs();
        const [{ id }] = getSearchResultTabs();
        await handleTabSearch({
          tabId: id,
          query: WORDS,
          page: 1,
        } as Parameters<typeof handleTabSearch>[0]);
      },
    ],
    [
      "a command without JavaScript",
      "command lost",
      async () => {
        const { matchBangCommand } =
          await import("../../src/server/extensions/commands/registry");
        const { renderNojsCommand } =
          await import("../../src/server/nojs/commands/commands");
        const match = matchBangCommand(`!lost ${WORDS}`);
        await renderNojsCommand(
          match as Parameters<typeof renderNojsCommand>[0],
          undefined,
          "en",
          ((key: string) => key) as Parameters<typeof renderNojsCommand>[3],
          1,
          false,
        );
      },
    ],
    [
      "an interceptor",
      "Lost interceptor threw",
      async () => {
        const { initInterceptors } =
          await import("../../src/server/extensions/interceptors/registry");
        const { runIntercepts } =
          await import("../../src/server/utils/extension-support/run-interceptors");
        await initInterceptors();
        await runIntercepts(WORDS);
      },
    ],
  ];

  test.each(ways)("%s can't reach its site", async (_who, start, run) => {
    await run();
    expect(said(start).length).toBeGreaterThan(0);
    expect(said(start).join("\n")).toContain("ECONNREFUSED");
    expect(said(WORDS)).toEqual([]);
  });
});
