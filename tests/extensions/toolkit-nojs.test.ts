import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { placeHomeSlots } from "../../src/server/render/home-slots";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const SERVER_SETTINGS = "../../src/server/utils/settings/server-settings";
const realSettings = { ...(await import(SERVER_SETTINGS)) };

const WRITTEN = [
  `<b onclick="a()" OnMouseOver=b() title="onclick">one</b>`,
  `<script>alert(1)</script><script type="module" src="/x.js"></script>`,
  `<svg onload="c()"><script>alert(2)</script><path d="M0 0"></path></svg>`,
  `<link rel="modulepreload" href="/x.js">`,
  `<noscript><i onclick="d()">two</i><script>alert(3)</script></noscript>`,
].join("");
const LEFT = `<b title="onclick">one</b><svg><path d="M0 0"></path></svg><i>two</i>`;
const SCRIPTS = /<script|\son[a-z]+\s*=|modulepreload/i;
const PAGE = `<html><body><main id="main-home"></main></body></html>`;

let folders: PluginFolders;

const run = async (query: string, nojs: boolean): Promise<string> => {
  const match = matchBangCommand(query);
  if (match?.type !== "command") throw new Error(`${query} is no command`);
  return (
    await match.command.execute(match.args, { authenticated: false, nojs })
  ).html;
};

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "raw/index.jsx": `import { extension, raw } from "degoog";
      const html = ${JSON.stringify(WRITTEN)};
      export default extension({ name: "raw", command: { trigger: "raw", execute: () => raw(html) }, slot: { position: "home", execute: () => raw(html) } });`,
    "card/index.jsx": `import { extension, Card } from "degoog";
      export default extension({ name: "card", command: { trigger: "card", execute: () => <Card image="/a.png" title="A">text</Card> } });`,
  });
  await initSlotPlugins();
  await initPlugins();
});

afterAll(async () => {
  await folders.close();
  prunePluginAssets(folders.dir);
  mock.module(SERVER_SETTINGS, () => realSettings);
});

test("a page without scripts has no script and no handler from a new extension", async () => {
  expect(await run("!raw", true)).toContain(LEFT);
  const card = await run("!card", true);
  expect(card).toContain("<img");
  expect(card).not.toMatch(SCRIPTS);
  const home = await onSide("new", () =>
    placeHomeSlots(PAGE, { authenticated: false, nojs: true }),
  );
  expect(home).toContain(LEFT);
  expect(home).not.toMatch(SCRIPTS);
});

test("every other page keeps them", async () => {
  expect(await run("!raw", false)).toContain(WRITTEN);
  expect(await run("!card", false)).toContain("onerror=");
});

test("a theme hears that the home page has cards, with and without scripts", async () => {
  mock.module(SERVER_SETTINGS, () => ({
    ...realSettings,
    getInstanceSettings: async () => ({ nojsEnabled: "true" }),
  }));
  const router = (await import("../../src/server/nojs/router")).default;
  const home = async (): Promise<string> =>
    (await router.request("/nojs")).text();
  expect(await onSide("new", home)).toContain('<html data-home-cards="shown"');
  expect(
    await onSide("new", () => placeHomeSlots(PAGE, { authenticated: false })),
  ).toContain('<html data-home-cards="expected"');
  await setSettings("raw-command", { disabled: "true" });
  expect(await onSide("new", home)).not.toContain("data-home-cards");
});
