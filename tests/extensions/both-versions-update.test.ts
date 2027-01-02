import { afterAll, beforeAll, expect, test } from "bun:test";
import { findPluginRoute } from "../../src/server/extensions/plugin-routes/registry";
import { STORE_TYPE_SPECS } from "../../src/server/extensions/store/store-types";
import {
  ExtensionStoreType,
  type PluginRouteContext,
} from "../../src/server/types/extension";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const PLUGINS = Array.from({ length: 15 }, (_, i) => `twin${i}`);
const UPDATES = 5;

const runs = new Map<string, number>();
Object.assign(globalThis, {
  countTwinRun: (name: string) => runs.set(name, (runs.get(name) ?? 0) + 1),
});

const ROUTES = `[{ method: "get", path: "/token", handler: () => new Response(token) }]`;

const oldVersion = (name: string, version: number): string => `
import { suffix } from "./words.js";
let token = "unset";
countTwinRun("${name} old");
export const slot = { id: "${name}", name: "${name}", description: "", position: "above-results", trigger: () => true,
  init() { token = "ready" + suffix; }, execute: async () => ({ html: token }) };
export const routes = ${ROUTES};
export const version = ${10 ** version};`;

const newVersion = (name: string, version: number): string => `
import { extension } from "degoog";
let token = "unset";
countTwinRun("${name} new");
export default extension({ name: "${name}", init() { token = "ready"; }, slot: { position: "above-results", trigger: () => true, execute: () => <p>{token}</p> }, routes: ${ROUTES} });
export const version = ${10 ** version};`;

let folders: PluginFolders;

const save = (version: number): Promise<void> =>
  folders.write(
    Object.fromEntries(
      PLUGINS.flatMap((name) => [
        [`${name}/words.js`, `export const suffix = " ${version}";`],
        [`${name}/index.js`, oldVersion(name, version)],
        [`${name}/index.jsx`, newVersion(name, version)],
      ]),
    ),
  );

const tokens = (isNew: boolean): Promise<string[]> =>
  Promise.all(
    PLUGINS.map(async (name) => {
      const route = findPluginRoute(name, "get", "/token", isNew);
      const answer = await route!.handler(
        new Request("http://search.example/token"),
        { authenticated: false } as PluginRouteContext,
      );
      return answer.text();
    }),
  );

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
});

afterAll(() => folders.close());

test("after an update each version runs once, and its slot and its routes share their variables", async () => {
  const { reload } = STORE_TYPE_SPECS[ExtensionStoreType.Plugin];
  for (let version = 1; version <= UPDATES; version++) {
    await save(version);
    runs.clear();
    await reload(true);
    expect(await tokens(false)).toEqual(PLUGINS.map(() => `ready ${version}`));
    expect(await tokens(true)).toEqual(PLUGINS.map(() => "ready"));
    expect([...runs.values()]).toEqual(PLUGINS.flatMap(() => [1, 1]));
  }
});
