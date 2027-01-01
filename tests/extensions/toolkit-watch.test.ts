import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { cp, mkdtemp, rm, symlink, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { tellLoaded } from "../../src/server/extensions/toolkit/news";
import { pageScript } from "../../src/server/extensions/toolkit/client-script";
import { watchSaves } from "../../src/server/extensions/toolkit/watch";
import { getToolkitStyles } from "../../src/server/utils/extension-support/plugin-assets";
import { logger } from "../../src/server/utils/logger";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const WAIT_MS = 5000;
const LOOK_EVERY_MS = 50;
const A_FEW_LOOKS_MS = 400;

const index = (answer: string, imports = ""): string => `
import { extension } from "degoog";
import { word } from "./word.ts";
${imports}
export default extension({ name: "Live", command: { trigger: "live", execute: (_args, { t }) => <p>${answer}{word}{t("end")}</p> } });
`;

const GOOD = {
  "live/index.jsx": index("one "),
  "live/word.ts": `export const word: string = "word";`,
  "live/locales/en.json": `{ "end": "." }`,
  "live/index.css": ".a { color: red }",
  "live/page.client.js": `export default () => { document.title = "one"; };`,
};

const answer = async (trigger = "live"): Promise<string> => {
  const match = matchBangCommand(`!${trigger}`);
  if (match?.type !== "command") return "no command";
  return (
    await match.command.execute(match.args, { authenticated: false })
  ).html.replace(/<[^>]*>/g, "");
};

const until = async (
  read: () => Promise<string>,
  wanted: string,
): Promise<void> => {
  const end = Date.now() + WAIT_MS;
  while ((await read()) !== wanted && Date.now() < end) await Bun.sleep(50);
  expect(await read()).toBe(wanted);
};

const printed = new WeakMap<object, string>();

const print = (arg: unknown): string => {
  if (typeof arg !== "object" || arg === null) return String(arg);
  const text = printed.get(arg) ?? Bun.inspect(arg);
  printed.set(arg, text);
  return text;
};

const lines = (from: { mock: { calls: unknown[][] } }): string[] =>
  from.mock.calls.map((args) => args.map(print).join(" "));

const untilTold = (text: string): Promise<void> =>
  until(
    async () => String(lines(warn).some((line) => line.includes(text))),
    "true",
  );

let folders: PluginFolders;
let elsewhere: string;
const warn = spyOn(logger, "warn").mockImplementation(() => {});
const info = spyOn(logger, "info").mockImplementation(() => {});
const watchBefore = process.env.DEGOOG_WATCH;

const script = (): Promise<string> =>
  pageScript(join(folders.dir, "live"), {
    base: "",
    folder: "live",
    namespace: "commands/live-command",
  });

beforeAll(async () => {
  process.env.DEGOOG_WATCH = "true";
  folders = await openPluginFolders();
  elsewhere = await mkdtemp(join(tmpdir(), "degoog-linked-"));
  clearPluginSettingsCache();
  await folders.write({
    ...GOOD,
    "old/index.js": oldCommand("old", "one"),
    "broken/index.jsx": index(
      "fixed ",
      `import { Crad } from "degoog";`,
    ).replaceAll("live", "broken"),
    "broken/word.ts": "export const other = 1;",
  });
  await watchSaves(
    (async () => {
      await initSlotPlugins();
      await initPlugins();
      await initPluginRoutes();
      tellLoaded();
    })(),
    LOOK_EVERY_MS,
  );
});

beforeEach(async () => {
  await folders.write(GOOD);
  await until(answer, "one word.");
  await Bun.sleep(A_FEW_LOOKS_MS);
  warn.mockClear();
  info.mockClear();
});

afterAll(async () => {
  if (watchBefore === undefined) delete process.env.DEGOOG_WATCH;
  else process.env.DEGOOG_WATCH = watchBefore;
  warn.mockRestore();
  info.mockRestore();
  await folders.close();
  await rm(elsewhere, { recursive: true, force: true });
});

test("the entry, a helper and a locale", async () => {
  await folders.write({ "live/index.jsx": index("two ") });
  await until(answer, "two word.");
  await folders.write({ "live/word.ts": `export const word = "helper";` });
  await until(answer, "two helper.");
  await folders.write({ "live/locales/en.json": `{ "end": "!" }` });
  await until(answer, "two helper!");
  const loaded = async (): Promise<string> =>
    String(
      lines(info).filter((line) => line.includes("Loaded live (!live)")).length,
    );
  await until(loaded, "3");
  expect(lines(warn)).toEqual([]);
}, 15000);

test("two quick saves end with the last one", async () => {
  await folders.write({ "live/index.jsx": index("first ") });
  await Bun.sleep(30);
  await folders.write({ "live/index.jsx": index("second ") });
  await until(answer, "second word.");
  await Bun.sleep(A_FEW_LOOKS_MS);
  expect(await answer()).toBe("second word.");
}, 15000);

test.each([
  ["an unclosed tag", { "live/index.jsx": index("<b>") }, "live/index.jsx:5:"],
  [
    "a component degoog doesn't have",
    { "live/index.jsx": index("", `import { Crad } from "degoog";`) },
    "Crad",
  ],
  [
    "a wrong name from a helper",
    { "live/word.ts": "export const other = 1;" },
    `"word"`,
  ],
  [
    "a package that isn't there",
    { "live/index.jsx": index("").replace(`"degoog"`, `"degoogg"`) },
    "degoogg",
  ],
  [
    "a name Bun doesn't have",
    { "live/index.jsx": index("", `import { nothingLikeIt } from "fs";`) },
    "nothingLikeIt",
  ],
  [
    "an error while it loads",
    { "live/word.ts": `export const word = "x"; throw new Error("boom");` },
    "boom",
  ],
  [
    "no trigger",
    { "live/index.jsx": index("").replace(`trigger: "live",`, "") },
    "command needs a trigger",
  ],
  ["a locale", { "live/locales/en.json": `{ "end": ` }, "locales/en.json"],
  ["an empty file", { "live/index.jsx": "" }, "export default extension"],
])(
  "%s keeps the last working version, until it's fixed",
  async (_name, files, reason) => {
    await folders.write(files as Record<string, string>);
    await untilTold("the last working version keeps running");
    expect(lines(warn).join("\n")).toContain(reason);
    await folders.write({
      "other/index.jsx": index("other ").replaceAll("live", "other"),
      "other/word.ts": GOOD["live/word.ts"],
    });
    await until(() => answer("other"), "other wordend");
    expect(await answer()).toBe("one word.");
    await rm(join(folders.dir, "other"), { recursive: true });
    await until(() => answer("other"), "no command");
    await folders.write({ ...GOOD, "live/index.jsx": index("fixed ") });
    await until(answer, "fixed word.");
  },
  15000,
);

test("index.css and the browser file keep the last working version too", async () => {
  const css = async (): Promise<string> =>
    (await getToolkitStyles())?.own ?? "";
  await folders.write({ "live/index.css": ".a { color: blue }" });
  await until(async () => String((await css()).includes("blue")), "true");
  await folders.write({ "live/index.css": ".a { color: green" });
  await untilTold("live/index.css has a mistake in it");
  expect(await css()).toContain("blue");

  expect(await script()).toContain('"one"');
  await folders.write({ "live/page.client.js": "export default () => {" });
  expect(await script()).toContain('"one"');
  await untilTold("live/page.client.js has a mistake in it");
  await folders.write({
    "live/page.client.js": GOOD["live/page.client.js"].replace("one", "three"),
  });
  expect(await script()).toContain('"three"');
}, 15000);

test("styles go with the part that had them", async () => {
  const count = async (): Promise<string> =>
    String((await getToolkitStyles())?.own.match(/color/g)?.length);
  expect(await count()).toBe("1");
  await folders.write({
    "live/index.jsx": index("").replace(
      "command: {",
      `slot: { position: "above-results", trigger: () => false, execute: () => null }, commandd: {`,
    ),
  });
  await until(answer, "no command");
  await Bun.sleep(A_FEW_LOOKS_MS);
  expect(await count()).toBe("1");
}, 15000);

test("a folder that was broken at the start, without a restart", async () => {
  expect(await answer("broken")).toBe("no command");
  await folders.write({
    "broken/index.jsx": index("fixed ").replaceAll("live", "broken"),
    "broken/word.ts": GOOD["live/word.ts"],
  });
  await until(() => answer("broken"), "fixed wordend");
}, 15000);

test("a new folder, and one that is deleted", async () => {
  expect(await answer("fresh")).toBe("no command");
  await folders.write({
    "fresh/index.jsx": index("fresh ").replaceAll("live", "fresh"),
    "fresh/word.ts": GOOD["live/word.ts"],
  });
  await until(() => answer("fresh"), "fresh wordend");
  await rm(join(folders.dir, "fresh"), { recursive: true });
  await until(() => answer("fresh"), "no command");
  expect(await answer()).toBe("one word.");
  expect(lines(warn)).toEqual([]);
}, 15000);

test("a linked folder", async () => {
  await cp(join(folders.dir, "live"), elsewhere, { recursive: true });
  await Bun.write(
    join(elsewhere, "index.jsx"),
    index("linked ").replaceAll("live", "linked"),
  );
  await symlink(elsewhere, join(folders.dir, "linked"));
  await until(() => answer("linked"), "linked word.");
  await Bun.write(join(elsewhere, "word.ts"), `export const word = "again";`);
  await until(() => answer("linked"), "linked again.");
  await unlink(join(folders.dir, "linked"));
  await until(() => answer("linked"), "no command");
}, 15000);

test("a folder with both versions reloads both", async () => {
  await folders.write({
    "both/index.jsx": index("new ").replaceAll("live", "both"),
    "both/word.ts": GOOD["live/word.ts"],
    "both/deprecated/index.js": oldCommand("both", "old one"),
  });
  const old = (): Promise<string> => onSide("old", () => answer("both"));
  await until(old, "old one");
  await folders.write({
    "both/deprecated/index.js": oldCommand("both", "old two"),
  });
  await until(old, "old two");
  expect(await answer("both")).toBe("new wordend");
}, 15000);

test("old extensions and files a plugin writes itself don't reload anything", async () => {
  await folders.write({
    "old/index.js": oldCommand("old", "two"),
    "live/data.json": "{}",
  });
  await Bun.sleep(A_FEW_LOOKS_MS);
  expect(await answer("old")).toBe("one");
  expect(lines(info)).toEqual([]);
}, 15000);

test("without the variable nobody looks", async () => {
  delete process.env.DEGOOG_WATCH;
  const timers = spyOn(globalThis, "setTimeout");
  await watchSaves(Promise.resolve());
  expect(timers).not.toHaveBeenCalled();
  timers.mockRestore();
  process.env.DEGOOG_WATCH = "true";
  expect(lines(info)).toEqual([]);
});

test("a mistake in the page script is in the log at the save, not at the next visit", async () => {
  await folders.write({ "live/page.client.js": "export default () => {;" });
  await untilTold("page.client.js has a mistake in it");
  expect(lines(warn).join("\n")).toContain("page.client.js:1");
});
