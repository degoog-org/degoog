import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import {
  getInterceptors,
  initInterceptors,
} from "../../src/server/extensions/interceptors/registry";
import {
  findPluginRoute,
  initPluginRoutes,
} from "../../src/server/extensions/plugin-routes/registry";
import {
  getSlotPluginById,
  initSlotPlugins,
} from "../../src/server/extensions/slots/registry";
import { runSlotPlugins } from "../../src/server/extensions/slots/run";
import { tellLoaded } from "../../src/server/extensions/toolkit/news";
import { syncVortexSignal } from "../../src/server/utils/extension-support/translation-circuit";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import type {
  CommandResult,
  PluginRoute,
} from "../../src/server/types/extension";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const commandOpen = (folder: string): string =>
  `<div class="command-result" data-ext="${folder}">`;

const command = (trigger: string, execute: string, more = ""): string => `
import { Badge, Button, Card, Icon, extension, raw } from "degoog";
${more}
export default extension({ name: "${trigger}", command: { trigger: "${trigger}", execute: ${execute} } });
`;

const run = async (
  trigger: string,
  context: Record<string, unknown> = {},
): Promise<CommandResult> => {
  const match = matchBangCommand(`!${trigger}`);
  if (match?.type !== "command") throw new Error(`no command ${trigger}`);
  return match.command.execute(match.args, {
    authenticated: false,
    ...context,
  });
};

const inside = async (
  trigger: string,
  context?: Record<string, unknown>,
): Promise<string> => {
  const { html } = await run(trigger, context);
  const open = commandOpen(trigger);
  expect(html.startsWith(open)).toBe(true);
  return html.slice(open.length, -"</div>".length);
};

const call = (route: PluginRoute, url = "http://x/"): Promise<Response> =>
  Promise.resolve(
    route.handler(new Request(url), { authenticated: true }, async () => ({
      locale: "it",
    })),
  );

let folders: PluginFolders;
const warn = spyOn(logger, "warn").mockImplementation(() => {});
const info = spyOn(logger, "info").mockImplementation(() => {});
const warnings = (): string =>
  warn.mock.calls.map((args) => args.map(String).join(" ")).join("\n");

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await setSettings("typed-command", {
    count: "7",
    tags: ["a", "b"],
    low: "-3",
    high: "99",
    cleared: "",
  });
  await folders.write({
    "parts/index.jsx": command(
      "parts",
      `(_args, { t, locale }) => <Card title="Hi" id="c"><Row who="<b>x</b>" /><Slow /><Badge modifier="ok">{1}</Badge><Icon name="fa-solid fa-dice" /><Button variant="primary">{t("go")}</Button></Card>`,
      `import { Row } from "./lib/row.jsx";\nconst Slow = async () => <i>slow</i>;`,
    ),
    "parts/lib/row.jsx": `export const Row = ({ who }, { t }) => <><li>{t("by", { who })}</li></>;`,
    "parts/locales/en.json": `{ "go": "Go", "by": "By {who}" }`,
    "parts/locales/it.json": `{ "go": "Vai", "by": "Di {who}" }`,
    "braces/index.jsx": command(
      "braces",
      `() => <p title="{{ t:secret }}">{"{{ t:secret }} {{{"}{raw("{{ t:secret }}")}</p>`,
    ),
    "braces/locales/en.json": `{ "secret": "translated" }`,
    "text/index.jsx": command("text", `() => "<b>bold</b>"`),
    "json/index.jsx": command(
      "json",
      `() => <p>{JSON.parse('{"k":"raw","html":"<img>"}')}</p>`,
    ),
    "nothing/index.jsx": command("nothing", `() => null`),
    "results/index.jsx": command(
      "results",
      `() => ({ title: "T", results: [{ title: "a", url: "https://a.example" }], totalPages: 3 })`,
    ),
    "typed/index.jsx": `
import { extension } from "degoog";
export default extension({
  name: "typed",
  settingsSchema: [
    { key: "on", label: "On", type: "toggle", default: true },
    { key: "count", label: "Count", type: "number", min: 1 },
    { key: "empty", label: "Empty", type: "number" },
    { key: "tags", label: "Tags", type: "multiselect" },
    { key: "city", label: "City", type: "text" },
    { key: "low", label: "Low", type: "number", min: 1, max: 12 },
    { key: "high", label: "High", type: "range", min: 1, max: 12 },
    { key: "cleared", label: "Cleared", type: "number", default: 4 },
  ],
  command: { trigger: "typed", execute: (_args, { settings }) => JSON.stringify(settings) },
});`,
    "ctx/index.jsx": command(
      "ctx",
      `(_args, ctx) => Object.keys(ctx).sort().join(" ")`,
    ),
    "several/index.jsx": `
import { extension } from "degoog";
let started = 0;
export default extension({
  name: "several",
  settingsSchema: [{ key: "city", label: "City", type: "text", default: "Rome" }],
  init: () => { started += 1; },
  command: { trigger: "several", execute: (_args, { settings }) => settings.city + started },
  slot: { position: "above-results", trigger: (q) => q === "several", execute: (q, { settings }) => <b>{settings.city}</b> },
  interceptor: { intercept: async (query, ctx) => ({ query: query + ("authenticated" in ctx) }) },
  routes: [
    { method: "get", path: "/part", handler: (_request, { query, t }) => <i>{query.q} {t("hi")}</i> },
    { method: "get", path: "/json", rateLimit: false, handler: () => Response.json({ ok: 1 }) },
    { method: "get", path: "/object", handler: () => ({ ok: 1 }) },
  ],
});`,
    "several/locales/en.json": `{ "hi": "hi" }`,
    "several/locales/it.json": `{ "hi": "ciao" }`,
    "no-trigger/index.jsx": `import { extension } from "degoog";\nexport default extension({ name: "x", command: { execute: () => "a" } });`,
    "no-extension/index.jsx": `import { Card } from "degoog";\nexport default { name: "x", trigger: "x", execute: () => <Card /> };`,
    "no-import/index.jsx": `export default extension({ name: "x", command: { trigger: "x", execute: () => "a" } });`,
    "old-with-jsx/index.js": `export default {};`,
    "old-with-jsx/index.jsx": `export const view = 1;`,
    "forgot/index.jsx": command("forgot", `(args) => { <b>{args}</b>; }`),
    "forgot-inside/index.jsx": command(
      "forgot-inside",
      `() => <p><Row /></p>`,
      `const Row = () => { <b>x</b>; };`,
    ),
    "unclosed/index.jsx": command("unclosed", `() => <p>a</b>`),
    "taken/index.jsx": command("parts", `() => "a"`),
    "typo/index.jsx": `import { extension, Crad } from "degoog";\nexport default extension({ name: "x", command: { trigger: "typo", execute: () => <Crad /> } });`,
  });
  await initSlotPlugins();
  await initInterceptors();
  await initPlugins();
  await initPluginRoutes();
});

afterAll(async () => {
  warn.mockRestore();
  info.mockRestore();
  await folders.close();
});

describe("what a new extension returns", () => {
  test("components of degoog and of its own, in the language of the visitor", async () => {
    expect(await inside("parts", { locale: "it" })).toBe(
      `<div class="degoog-panel degoog-card" id="c">` +
        `<h3 class="degoog-panel--slot-title">Hi</h3>` +
        `<li>Di &lt;b&gt;x&lt;/b&gt;</li><i>slow</i>` +
        `<span class="degoog-badge degoog-badge--ok">1</span>` +
        `<i class="fa-solid fa-dice"></i>` +
        `<button class="btn btn--primary degoog-btn degoog-btn--primary" type="button">Vai</button>` +
        `</div>`,
    );
  });

  test("two visitors at once each get their own language", async () => {
    const asked = Array.from({ length: 30 }, (_, i) => (i % 2 ? "it" : "en"));
    const pages = await Promise.all(
      asked.map((locale) => inside("parts", { locale })),
    );
    expect(
      pages.every((html, i) =>
        html.includes(asked[i] === "it" ? "Di " : "By "),
      ),
    ).toBe(true);
  });

  test("braces in text stay text, and raw() still gets translated", async () => {
    const match = matchBangCommand("!braces");
    if (match?.type !== "command") throw new Error("no command");
    const html = syncVortexSignal(
      await inside("braces"),
      match.command.t!,
      "en",
    );
    expect(html).toBe(
      `<p title="&#123;{ t:secret }}">&#123;{ t:secret }} &#123;&#123;{translated</p>`,
    );
  });

  test("a string with tags in it shows up as text, and the log says why", async () => {
    expect(await inside("text")).toBe("&lt;b&gt;bold&lt;/b&gt;");
    expect(warnings()).toContain("text returned a string with HTML in it");
  });

  test("an object from somebody's JSON never becomes HTML", async () => {
    const consoleWarn = spyOn(console, "warn").mockImplementation(() => {});
    expect(await inside("json")).toBe("<p></p>");
    consoleWarn.mockRestore();
  });

  test("nothing, and results without html, print no empty box", async () => {
    expect(await run("nothing")).toMatchObject({ title: "nothing", html: "" });
    expect(await run("results")).toMatchObject({
      title: "T",
      html: "",
      totalPages: 3,
    });
  });
});

describe("ctx", () => {
  test("settings have real types, with defaults, and numbers keep to min and max", async () => {
    const text = (await inside("typed")).replaceAll("&quot;", '"');
    expect(JSON.parse(text)).toEqual({
      on: true,
      count: 7,
      tags: ["a", "b"],
      city: "",
      low: 1,
      high: 12,
      cleared: 4,
    });
  });

  test("a command gets this, and nothing that is only for old plugins", async () => {
    expect((await inside("ctx")).split(" ")).toEqual(
      [
        "ago",
        "apiBase",
        "authenticated",
        "bangs",
        "clientIp",
        "dir",
        "engines",
        "fetch",
        "file",
        "id",
        "locale",
        "nojs",
        "page",
        "pluginId",
        "proxies",
        "readFile",
        "routeUrl",
        "searchType",
        "searchTypes",
        "settings",
        "signFaviconUrl",
        "signProxyUrl",
        "t",
        "useCache",
      ].sort(),
    );
  });
});

describe("one extension with several parts", () => {
  test("starts once and shares its settings", async () => {
    expect(await inside("several")).toBe("Rome1");
    expect(getSlotPluginById("several-command")?.name).toBe("several");
    const [panel] = await runSlotPlugins("several");
    expect(panel).toMatchObject({
      id: "several-command",
      html: `<div data-ext="several"><b>Rome</b></div>`,
    });
  });

  test("an interceptor doesn't know who is asking", async () => {
    const [interceptor] = getInterceptors();
    expect((await interceptor.intercept("q ")).query).toBe("q false");
  });

  test("routes answer with a component or a Response, and have a rate limit", async () => {
    const part = findPluginRoute("several", "get", "/part")!;
    const json = findPluginRoute("several", "get", "/json")!;
    const response = await call(part, "http://x/?q=%3Cb%3E");
    expect(await response.text()).toBe("<i>&lt;b&gt; ciao</i>");
    expect(response.headers.get("content-type")).toBe(
      "text/html; charset=utf-8",
    );
    expect(await (await call(json)).json()).toEqual({ ok: 1 });
    expect([part.rateLimit, json.rateLimit]).toEqual([true, false]);
    expect(call(findPluginRoute("several", "get", "/object")!)).rejects.toThrow(
      "Response.json",
    );
  });
});

test("the log says once what was loaded, without a trigger somebody else has", () => {
  tellLoaded();
  tellLoaded();
  const loaded = info.mock.calls
    .map((args) => String(args[1]))
    .filter((line) => line.startsWith("Loaded several"));
  expect(loaded).toEqual([
    "Loaded several (!several, slot, interceptor, routes: 3)",
  ]);
  expect(
    info.mock.calls.some((args) => String(args[1]).startsWith("Loaded taken")),
  ).toBe(false);
});

describe("mistakes are in the log, with the file", () => {
  test.each([
    ["no-trigger", "command needs a trigger"],
    ["no-extension", "export default extension({ ... })"],
    ["typo", "Crad"],
    ["unclosed", "Expected closing JSX tag"],
  ])("%s", (folder, reason) => {
    const line = warn.mock.calls.find((args) =>
      String(args[1]).includes(`${folder}/index.jsx`),
    );
    expect(String(line?.[2])).toContain(reason);
  });

  test("a forgotten return, and where", async () => {
    await run("nothing");
    expect(warnings()).not.toContain("gave back nothing");
    await run("forgot");
    await run("forgot");
    await run("forgot-inside");
    expect(warnings().match(/\S+: .* gave back nothing/g)).toEqual([
      "forgot: the command gave back nothing",
      "forgot-inside: <Row> gave back nothing",
    ]);
  });

  test("a trigger somebody else has, and who", () => {
    expect(warnings()).toContain(
      'taken has no command, because "parts" belongs to parts',
    );
  });

  test("a plugin that takes nothing from degoog", () => {
    const told = warn.mock.calls.filter((args) =>
      String(args[1]).includes("no-import/index.jsx"),
    );
    expect(told.map((args) => args[1])).toEqual([
      expect.stringContaining('nothing in it comes from "degoog"'),
    ]);
    expect(warnings()).not.toContain("old-with-jsx");
  });
});
