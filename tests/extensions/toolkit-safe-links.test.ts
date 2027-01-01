import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { logger } from "../../src/server/utils/logger";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const CODE = "javascript:alert(1)";
const warn = spyOn(logger, "warn").mockImplementation(() => {});
let folders: PluginFolders;

const run = (query: string, nojs = false): Promise<string> =>
  onSide("new", async () => {
    const match = matchBangCommand(query);
    if (match?.type !== "command") throw new Error(`${query} is no command`);
    return (
      await match.command.execute(match.args, { authenticated: false, nojs })
    ).html;
  });

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "links/index.jsx": `
import { Button, extension, raw } from "degoog";
import Box from "./box.client.jsx";
const Link = ({ url }) => <a href={url}>a</a>;
export default extension({
  name: "links",
  command: {
    trigger: "links",
    execute: (url) => <><Link url={url} /><form action={url}><Button formaction={url}>b</Button></form><Box url={url} />{raw('<a href="' + url + '">c</a>')}</>,
  },
});`,
    "links/box.client.jsx": `export default ({ url }) => <a class="box" href={url}>d</a>;`,
    "before/index.js": `export default { name: "before", description: "", trigger: "before", execute: async (url) => ({ title: "", html: '<a href="' + url + '">a</a>' }) };`,
  });
  await initPlugins();
});

beforeEach(() => void warn.mockClear());

afterAll(async () => {
  await folders.close();
  warn.mockRestore();
});

test("an address that runs code is left out everywhere but in raw(), and told without the address", async () => {
  const html = await run(`!links ${CODE}`);
  expect(html).toContain("<a>a</a><form><button");
  expect(html).not.toContain("formaction");
  expect(html).toContain(`<a class="box">d</a>`);
  expect(html).toContain(`<a href="${CODE}">c</a>`);
  const told = warn.mock.calls.flat().join("\n");
  expect(told).toContain("links: the href of a <a> is left out");
  expect(told).toContain("links: the formaction of a <button> is left out");
  expect(told).not.toContain("alert");
});

test("other addresses stay, also those of other apps", async () => {
  for (const url of ["https://far.example/", "/search", "obsidian://open"]) {
    expect(await run(`!links ${url}`)).toContain(
      `<a href="${url}">a</a><form action="${url}">`,
    );
  }
  expect(warn).not.toHaveBeenCalled();
});

test("an old plugin's links stay as they are", async () => {
  expect(await run(`!before ${CODE}`)).toContain(`<a href="${CODE}">a</a>`);
});
