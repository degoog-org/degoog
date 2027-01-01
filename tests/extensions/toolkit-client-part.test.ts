import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { join } from "path";
import { Hono } from "hono";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { placeHomeSlots } from "../../src/server/render/home-slots";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import pluginAssetRoutes from "../../src/server/routes/extensions/plugin-assets";
import { applyPagePlaceholders } from "../../src/server/routes/pages/render";
import type { Translate } from "../../src/server/types/extension";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import { renderHtml } from "../../src/shared/ui/tribute/html";
import { expand } from "../../src/shared/ui/toolkit/part";
import type { VNode } from "../../src/shared/ui/tribute/types";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const PASSWORD = "made-up-password";
const WRONG_SETTINGS = { key: PASSWORD, user: "sam" };
const HEAD = "<html><head>__PLUGIN_ASSETS__</head></html>";
const HOME = `<html lang="en"><body><main id="main-home"><h1>degoog</h1></main></body></html>`;

const FEED = `
import { Badge, Button, Card, Icon } from "degoog";
const Row = ({ item }) => <Card class="row"><a href={item.url}>{item.title}</a> <Badge>{item.n}</Badge></Card>;
export default function Feed({ items }, { state }) {
  return <div class="feed">{(state.items ?? items).map((item) => <Row key={item.n} item={item} />)}
    <Button aria-label="Mark <all>" onClick={() => {}}><Icon name="check" /></Button></div>;
}
export const mount = async (_props, { state, api }) => { state.items = await api("feed"); };
`;

const command = (
  name: string,
  imports: string,
  shown: string,
  more = "",
): string => `
import { extension } from "degoog";
${imports}
export default extension({
  name: "${name}",
  ${more}
  command: { trigger: "${name}", execute: async (args, ctx) => ${shown} },
});`;

const homeSlot = (name: string, execute: string): string => `
import { extension } from "degoog";
import Box from "./box.client.jsx";
export default extension({ name: "${name}", slot: { position: "home", nojs: true, execute: ${execute} } });`;

const BOX = `export default ({ word }) => <p>{word}</p>;`;
const ITEMS = [
  { n: 1, url: "https://a.example/?a=1&b=2", title: "Tom & <b>Jerry</b>" },
  { n: 2, url: "https://b.example/", title: "Two" },
];

const app = new Hono()
  .route("/", extensionRoutes)
  .route("/", pluginAssetRoutes);
const t = ((key: string) => key) as Translate;
const warn = spyOn(logger, "warn").mockImplementation(() => {});
let folders: PluginFolders;

const head = (side: Side = "new"): Promise<string> =>
  onSide(side, () =>
    applyPagePlaceholders(HEAD, t, { locale: "en", theme: null }),
  );

const run = (query: string, nojs = false): Promise<string> =>
  onSide("new", async () => {
    const match = matchBangCommand(query);
    if (match?.type !== "command") throw new Error(`${query} is no command`);
    return (
      await match.command.execute(match.args, { authenticated: false, nojs })
    ).html;
  });

const home = (nojs = false): Promise<string> =>
  onSide("new", () => placeHomeSlots(HOME, { authenticated: false, nojs }));

const told = (): string =>
  warn.mock.calls
    .flat()
    .map((each) => (typeof each === "string" ? each : Bun.inspect(each)))
    .join("\n");

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "feed/index.jsx": command(
      "feed",
      `import Feed from "./feed.client.jsx";`,
      `<><Feed items={${JSON.stringify(ITEMS)}} /><noscript><p>needs a script</p></noscript></>`,
    ),
    "feed/feed.client.jsx": FEED,
    "feed/reader.ts": "export const key: string = 'server only';",
    "feed/worker.client.js": "self.onmessage = () => {};",
    "feed/picture.svg": "<svg/>",
    "feed/files.js": "export const key = 'server only';",
    "files/index.jsx": command(
      "files",
      "",
      `<p>{ctx.file("worker.client.js")} {ctx.file("picture.svg")}</p>`,
    ),
    "wrong/index.jsx": command(
      "wrong",
      `import Box from "./box.client.jsx";`,
      `<Box word={args === "date" ? new Date() : args === "secret" ? "x" + ctx.settings.key : args === "plain" ? ctx.settings.user : () => {}} />`,
      `settingsSchema: [{ key: "key", label: "Key", type: "password" }, { key: "user", label: "User", type: "text" }],`,
    ),
    "wrong/box.client.jsx": BOX,
    "routes/index.jsx": `import { extension } from "degoog";\nexport default extension({ name: "Routes", routes: [{ method: "get", path: "/x", handler: () => new Response("x") }] });`,
    "routes/page.client.js": `export default ({ t }) => { document.title = t("hello"); };`,
    "routes/index.css": ".only { color: red }",
    "routes/locales/en.json": `{ "hello": "Hello from routes" }`,
    "window/index.jsx": command(
      "window",
      `import Box from "./box.client.jsx";`,
      "<Box />",
    ),
    "window/box.client.jsx": `import "./library.client.js";\n${BOX}`,
    "window/library.client.js": "export const width = window.innerWidth;",
    "both/index.js": oldCommand("both", "old"),
    "both/index.jsx": homeSlot("both", `() => <Box word="from both" />`),
    "both/box.client.jsx": BOX,
    "quiet/index.jsx": homeSlot("quiet", "() => null"),
    "quiet/box.client.jsx": BOX,
    "slow/index.jsx": homeSlot("slow", "() => new Promise(() => {})"),
    "slow/box.client.jsx": BOX,
    "plain/index.jsx": homeSlot(
      "plain",
      `() => <noscript>no scripts here</noscript>`,
    ),
    "plain/box.client.jsx": BOX,
  });
  await initSlotPlugins();
  await initPlugins();
  await initPluginRoutes();
  await setSettings("wrong-command", WRONG_SETTINGS);
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
  prunePluginAssets(folders.dir);
});

describe("a component in a .client file", () => {
  test("is in the page before any script, and the browser draws the same HTML", async () => {
    const html = await run("!feed");
    const shown = html.match(/<degoog-part[^>]*>(.*)<\/degoog-part>/s)?.[1];
    const { default: Feed } = (await import(
      join(folders.dir, "feed/feed.client.jsx")
    )) as {
      default: (props: object, ctx: object) => unknown;
    };
    const ctx = { state: {} };
    expect(shown).toBe(
      renderHtml(expand(Feed({ items: ITEMS }, ctx), ctx) as VNode),
    );
    expect(shown).toContain("Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;");
  });

  test("brings the shared script only when an extension has one", async () => {
    const shared = /src="\/extensions\/degoog\.js\?v=\w+"/;
    expect(await head()).toMatch(shared);
    const ids = [
      "feed-command",
      "wrong-command",
      "both-slot",
      "quiet-slot",
      "slow-slot",
      "plain-slot",
    ];
    await Promise.all(ids.map((id) => setSettings(id, { disabled: "true" })));
    expect(await head()).not.toContain("degoog.js");
    await Promise.all(
      ids.map((id) =>
        setSettings(id, {
          ...(id === "wrong-command" && WRONG_SETTINGS),
          disabled: "",
        }),
      ),
    );
    expect(await head()).toMatch(shared);
  });

  test("leaves its own code out of the page until it's used, and keeps the components in the shared one", async () => {
    expect(await head()).not.toContain("feed.client.js");
    const [, address] = (await run("!feed")).match(/data-part="([^"]+)"/)!;
    const code = await (await app.request(`/extensions/${address}`)).text();
    expect(code).toMatch(/from"\.\.\/degoog\.js\?v=\w+"/);
    expect(code).not.toContain("server only");
    expect(Buffer.byteLength(code)).toBeLessThan(1500);
  });

  test("gives way to what's in <noscript> on a page without scripts", async () => {
    const html = await run("!feed", true);
    expect(html).toContain("<p>needs a script</p>");
    expect(html).not.toContain("noscript");
    expect(html).not.toContain("degoog-part");
  });
});

describe("what a component gets", () => {
  test("has to be plain data", async () => {
    for (const args of ["date", "function"])
      await expect(run(`!wrong ${args}`)).rejects.toThrow(
        "word has to be plain data",
      );
  });

  test("is never a secret setting, and the error doesn't say it", async () => {
    const failed = await run("!wrong secret").then(() => "", String);
    expect(failed).toContain(`the setting "key" is secret`);
    expect(failed).not.toContain(PASSWORD);
    expect(await run("!wrong plain")).toContain("<p>sam</p>");
  });
});

describe("files", () => {
  test("ctx.file knows where a script and a picture are", async () => {
    expect(await run("!files")).toContain(
      "<p>/extensions/files/worker.client.js /plugins/files/picture.svg</p>",
    );
    const worker = await app.request("/extensions/feed/worker.client.js");
    expect(worker.headers.get("content-type")).toContain(
      "application/javascript",
    );
    expect(await worker.text()).toContain("onmessage");
    expect(
      (await app.request("/plugins/feed/picture.svg")).headers.get(
        "content-type",
      ),
    ).toBe("image/svg+xml");
  });

  test("the server's own stay there", async () => {
    for (const path of [
      "extensions/feed/reader.js",
      "extensions/feed/files.js",
      "extensions/feed/index.js",
      "extensions/feed/..%2Ffeed%2Freader.client.js",
      "plugins/feed/reader.ts",
      "plugins/feed/files.js",
      "plugins/feed/index.jsx",
      "plugins/feed/feed.client.jsx",
    ]) {
      expect([path, (await app.request(`/${path}`)).status]).toEqual([
        path,
        404,
      ]);
    }
  });

  test("a library that needs the browser says how to load it", () => {
    expect(told()).toContain("window is not defined on the server");
    expect(told()).toContain(`await import("./chart.client.js")`);
  });
});

test("an extension with only routes has its script, styles and words", async () => {
  const html = await head();
  expect(html).toMatch(/src="\/extensions\/routes\/page\.client\.js\?v=\w+"/);
  expect(html).toContain("Hello from routes");
  expect(await (await app.request("/extensions/styles.css")).text()).toContain(
    ".only",
  );
});

describe("the home page", () => {
  test("shows what a slot returns, leaves out the slow one and the empty one", async () => {
    const html = await home();
    expect(html).toContain("<p>from both</p>");
    expect(html).toContain("data-home-cards=");
    expect(html.match(/data-ext=/g)).toHaveLength(2);
    expect(told()).toContain("slow-slot is not on the home page");
  });

  test("has no room for it on a page without scripts, unless there's something to show", async () => {
    const html = await home(true);
    expect(html).toContain("no scripts here");
    expect(html).not.toContain("from both");
    expect(html).not.toContain("data-home-cards");
  });

  test("isn't touched for a theme that gets the old version", async () => {
    await setSettings("plain-slot", { disabled: "true" });
    await setSettings("slow-slot", { disabled: "true" });
    await setSettings("quiet-slot", { disabled: "true" });
    expect(
      await onSide("old", () => placeHomeSlots(HOME, { authenticated: false })),
    ).toBe(HOME);
  });
});

test("a disabled extension hands out nothing", async () => {
  await setSettings("feed-command", { disabled: "true" });
  expect((await app.request("/extensions/feed/feed.client.js")).status).toBe(
    404,
  );
});
