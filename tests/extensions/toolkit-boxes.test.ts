import { afterAll, beforeAll, expect, test } from "bun:test";
import { Hono } from "hono";
import { initPlugins, matchBangCommand } from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import { openPluginFolders, type PluginFolders } from "../helpers/plugin-folders";

const app = new Hono().route("/", extensionRoutes);
let folders: PluginFolders;

const codeOf = async (path: string): Promise<string> => (await app.request(`/extensions/${path}`)).text();

const run = (query: string): Promise<string> =>
  onSide("new", async () => {
    const match = matchBangCommand(query);
    if (match?.type !== "command") throw new Error(`${query} is no command`);
    return (await match.command.execute(match.args, { authenticated: false })).html;
  });

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "rows/index.jsx": `
import { extension } from "degoog";
import Rows from "./rows.client.jsx";
export default extension({ name: "rows", command: { trigger: "rows", execute: () => <Rows /> } });`,
    "rows/rows.client.jsx": `
import Row from "./parts/row.client.jsx";
export default function Rows(_props, { state }) {
  state.word = "outside";
  return <>{["A", "B"].map((name) => <Row key={name} name={name} onGone={() => {}} />)}</>;
}`,
    "rows/parts/row.client.jsx": `
export default ({ name }, { state }) => <p>{name} {state.word ?? "own state"}</p>;
export const mount = async () => { await import("../lib/big.client.js"); };`,
    "rows/lib/big.client.js": `export const big = "a big library";`,
  });
  await initPlugins();
});

afterAll(() => folders.close());

test("a component from another .client file gets a box and state of its own", async () => {
  const html = await run("!rows");
  expect(html).toContain("<degoog-part><p>A own state</p></degoog-part><degoog-part><p>B own state</p></degoog-part>");
  expect(html.match(/data-part=/g)).toHaveLength(1);
  expect((await codeOf("rows/rows.client.js")).match(/keepPart/g)).toHaveLength(2);
});

test("a library behind import() stays a file of its own", async () => {
  const code = await codeOf("rows/rows.client.js");
  expect(code).not.toContain("a big library");
  expect(code).toContain('import("./lib/big.client.js")');
  expect(await codeOf("rows/lib/big.client.js")).toContain("a big library");
});
