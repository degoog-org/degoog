import {
  afterAll,
  beforeAll,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { join } from "path";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { initServerKey } from "../../src/server/utils/security/server-key";
import {
  Card,
  type CardProps,
} from "../../src/shared/ui/components/primitives/card";
import { jsx } from "../../src/shared/ui/jsx-runtime";
import { renderHtml } from "../../src/shared/ui/tribute/html";
import { ago } from "../../src/shared/utils/ago";
import { shortAddress } from "../../src/shared/utils/url";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const CORE_RESULT = join(
  import.meta.dir,
  "../../src/public/themes/degoog-theme/search-templates/result.html",
);
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const before = (ms: number): number => Date.now() - ms;

const command = (name: string, execute: string): string => `
import { Badge, Result, extension } from "degoog";
export default extension({ name: "${name}", command: { trigger: "${name}", execute: ${execute} } });`;

let folders: PluginFolders;

const run = (query: string, locale = "en"): Promise<string> =>
  onSide("new", async () => {
    const match = matchBangCommand(query);
    if (match?.type !== "command") throw new Error(`${query} is no command`);
    return (
      await match.command.execute(match.args, { authenticated: false, locale })
    ).html;
  });

const classesIn = (html: string): string[] =>
  [...html.matchAll(/class="([^"]+)"/g)].flatMap(([, names]) =>
    names.split(/\s+/),
  );

beforeAll(async () => {
  await initServerKey();
  folders = await openPluginFolders();
  await folders.write({
    "full/index.jsx": command(
      "full",
      `() => <Result title="Tom & <b>" url="https://a.example/game/1/?x=1" snippet="Cat" image="/a.png" favicon="/b.png" address="a.example · pc"><Badge>PC</Badge></Result>`,
    ),
    "small/index.jsx": command(
      "small",
      `() => <Result title="Tom" url="https://a.example/game/1/?x=1" />`,
    ),
    "bad/index.jsx": command(
      "bad",
      `() => <Result title="Tom" url="javascript:alert(1)" image="https://far.example/a.png" />`,
    ),
    "when/index.jsx": command(
      "when",
      `(args, { ago }) => <p>{ago(Number(args))}</p>`,
    ),
  });
  await initPlugins();
});

afterAll(async () => {
  await folders.close();
  prunePluginAssets(folders.dir);
});

describe("Result", () => {
  test("uses the classes core's own results have, in their order", async () => {
    const core = classesIn(await Bun.file(CORE_RESULT).text());
    const names = classesIn(await run("!full")).filter(
      (name) => name.includes("result") && name !== "command-result",
    );
    expect(names.filter((name) => !core.includes(name))).toEqual([]);
    expect(
      [...names].sort((a, b) => core.indexOf(a) - core.indexOf(b)),
    ).toEqual(names);
  });

  test("shows what it's given", async () => {
    const html = await run("!full");
    expect(html).toContain("Tom &amp; &lt;b&gt;</a>");
    expect(html).toContain(
      `href="https://a.example/game/1/?x=1" target="_blank" rel="noopener noreferrer"`,
    );
    expect(html).toContain(">a.example · pc</cite>");
    expect(html).toContain(`data-favicon-host="a.example"`);
    expect(html).toContain("onerror=");
    expect(html).toContain(`<span class="degoog-badge">PC</span>`);
  });

  test("needs only a title and an address", async () => {
    const html = await run("!small");
    expect(html).toContain(">a.example/game/1</cite>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<p");
  });

  test("runs no script from an address, and a far picture goes through degoog", async () => {
    const html = await run("!bad");
    expect(html).toContain(`href=""`);
    expect(html).toContain(`src="/api/proxy/image?`);
  });
});

test.each([
  [10 * SECOND, "now", "ora"],
  [300 * SECOND, "5m ago", "5 min fa"],
  [3 * HOUR, "3h ago", "3 h fa"],
  [50 * HOUR, "2d ago", "2 gg fa"],
])(
  "ctx.ago, %i ms back, in the visitor's language",
  async (ms, english, italian) => {
    expect(await run(`!when ${before(ms)}`)).toContain(`<p>${english}</p>`);
    expect(await run(`!when ${before(ms)}`, "it")).toContain(
      `<p>${italian}</p>`,
    );
  },
);

test("ago takes what feeds and answers have for a date", () => {
  expect(ago(new Date(before(3 * HOUR)).toISOString(), "en")).toBe("3h ago");
  expect(ago(new Date(before(3 * HOUR)), "en")).toBe("3h ago");
  expect(ago(before(-HOUR), "en")).toBe("now");
  expect(ago("2020-03-05T12:00:00Z", "en")).toBe("Mar 5, 2020");
  for (const nothing of [null, undefined, "", "soon"])
    expect(ago(nothing, "en")).toBe("");
});

test("ago names the year only when it isn't this one", () => {
  setSystemTime(new Date("2026-06-20T12:00:00Z"));
  try {
    expect(ago("2026-03-05T12:00:00Z", "en")).toBe("Mar 5");
    expect(ago("2025-12-31T12:00:00Z", "it")).toBe("31 dic 2025");
  } finally {
    setSystemTime();
  }
});

test("shortAddress leaves out what nobody reads", () => {
  expect(shortAddress("https://a.example/")).toBe("a.example");
  expect(shortAddress("https://a.example/b/?c=1#d")).toBe("a.example/b");
  expect(shortAddress("no address")).toBe("no address");
});

describe("Card with a picture and a link", () => {
  const draw = (props: CardProps): string => renderHtml(Card(props));

  test("is the card it always was without them", () => {
    expect(draw({ title: "Tom", children: "Cat" })).toBe(
      `<div class="degoog-panel degoog-card"><h3 class="degoog-panel--slot-title">Tom</h3>Cat</div>`,
    );
  });

  test("the title is the link", () => {
    expect(draw({ title: "Tom", href: "https://a.example/" })).toContain(
      `<h3 class="degoog-panel--slot-title"><a class="degoog-card-link" href="https://a.example/" target="_blank" rel="noopener noreferrer">Tom</a></h3>`,
    );
    expect(draw({ title: "Tom", href: "javascript:alert(1)" })).toContain(
      `href=""`,
    );
    expect(() => draw({ href: "https://a.example/" })).toThrow(
      "href needs a title",
    );
  });

  test("the box stays when there is no picture", () => {
    expect(draw({ image: "/a.png" })).toContain(
      `<div class="degoog-card-picture"><img class="degoog-card-photo" src="/a.png"`,
    );
    for (const image of [undefined, null, ""]) {
      expect(draw({ image })).toContain(
        `<div class="degoog-card-picture"></div>`,
      );
    }
    expect(draw({ image: jsx("i", { class: "own" }) })).toContain(
      `<div class="degoog-card-picture"><i class="own"></i></div>`,
    );
  });

  test("the favicon fills in for a missing picture, and only then", () => {
    const favicon = "/f.ico";
    const site = `<div class="degoog-card-picture"><img class="degoog-card-favicon" src="/f.ico"`;
    for (const props of [
      { favicon },
      { favicon, image: undefined },
      { favicon, image: "" },
    ])
      expect(draw(props)).toContain(site);
    expect(draw({ favicon, image: "/a.png" })).not.toContain(
      "degoog-card-favicon",
    );
  });

  test("a card that ends with its title has no gap below it", () => {
    expect(draw({ title: "Tom" })).toContain("degoog-card--short");
    expect(draw({ title: "Tom", children: false })).toContain(
      "degoog-card--short",
    );
    expect(draw({ title: "Tom", children: "Cat" })).not.toContain(
      "degoog-card--short",
    );
  });

  test("the line above comes before the title", () => {
    expect(draw({ above: "BBC", title: "Tom" })).toContain(
      `<small class="degoog-card-above">BBC</small><h3`,
    );
    expect(draw({ above: "", title: "Tom" })).not.toContain("<small");
  });
});
