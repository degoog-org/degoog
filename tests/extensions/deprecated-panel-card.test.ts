import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { readFile } from "fs/promises";
import { Hono } from "hono";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import { safeToLog } from "../../src/server/extensions/known-secrets";
import { reapplyStored } from "../../src/server/extensions/settings-sync";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { runSlotPlugins } from "../../src/server/extensions/slots/run";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import type { ExtensionMeta } from "../../src/server/types/extension";
import {
  clearPluginSettingsCache,
  removeSettings,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const FIELDS = `[
  { key: "city", label: "City", type: "text", default: "Rome" },
  { key: "token", label: "Token", type: "password", secret: true },
]`;

const OLD = `
const shown = { command: {}, slot: {} };
const say = (part) => part + " " + shown[part].city + " " + (shown[part].token ?? "");
const settingsSchema = ${FIELDS};
export const slot = {
  name: "Town", description: "", position: "above-results", slotPositions: ["above-results", "below-results"],
  settingsSchema, configure(settings) { shown.slot = settings; },
  trigger: () => true, execute: async () => ({ html: say("slot") }),
};
export default {
  name: "Town", description: "", trigger: "TRIGGER",
  settingsSchema, configure(settings) { shown.command = settings; },
  execute: async () => ({ title: "", html: say("command") }),
};`;

const NEW = `
import { extension } from "degoog";
let first = "";
const say = ({ settings }) => <p>{settings.city} {settings.token ? "has a token" : ""} first {first}</p>;
export default extension({
  name: "Town",
  init({ settings }) { first = settings.city; },
  settingsSchema: ${FIELDS},
  command: { trigger: "TRIGGER", execute: (_args, ctx) => say(ctx) },
  slot: { position: "above-results", slotPositions: ["above-results", "below-results"], trigger: () => true, execute: (_query, ctx) => say(ctx) },
});`;

const CARD = "town-command";
const PANEL = "town-slot";
const PANELS = [
  PANEL,
  "renamed-slot",
  "a-slot",
  "never-had-one-slot",
  "one-card-slot",
  "wikipedia-slot",
];
const app = new Hono().route("/", extensionRoutes);

const NO_PASSWORD = "DEGOOG_DANGEROUSLY_NO_PASSWORD";
const passwordBefore = process.env[NO_PASSWORD];

let folders: PluginFolders;

const panel = async (side: Side, id: string) =>
  (await onSide(side, () => runSlotPlugins("cats"))).find(
    (each) => each.id === id,
  );

const command = (side: Side): Promise<string> =>
  onSide(side, async () => {
    const match = matchBangCommand("!town");
    if (match?.type !== "command") throw new Error("no command");
    return (await match.command.execute("", { authenticated: false })).html;
  });

const card = async (side: Side, id: string): Promise<ExtensionMeta> => {
  const res = await onSide(side, () => app.request("/api/extensions"));
  const groups = (await res.json()) as Record<string, ExtensionMeta[]>;
  return Object.values(groups)
    .flat()
    .find((each) => each.id === id)!;
};

const save = async (values: Record<string, unknown>): Promise<void> => {
  const res = await app.request(`/api/extensions/${CARD}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  expect(res.status).toBe(200);
};

const stored = async (): Promise<Record<string, unknown>> =>
  JSON.parse(await readFile(process.env.DEGOOG_PLUGIN_SETTINGS_FILE!, "utf-8"));

beforeAll(async () => {
  process.env[NO_PASSWORD] = "true";
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  const named = (trigger: string) => NEW.replace("TRIGGER", trigger);
  const old = (trigger: string) => OLD.replace("TRIGGER", trigger);
  await folders.write({
    "town/deprecated/index.js": old("town"),
    "town/index.jsx": named("town"),
    "renamed/index.js": old("renamed"),
    "renamed/index.jsx": named("renamed").replace(
      "extension({",
      `extension({ id: "own",`,
    ),
    "a/index.js": old("a"),
    "a/index.jsx": named("a"),
    "a-slot/index.js": old("a-slot"),
    "a-slot/index.jsx": named("a-slot"),
    "never-had-one/index.js": old("never").replace(
      "export const slot",
      "const slot",
    ),
    "never-had-one/index.jsx": named("never"),
    "one-card/index.js": `${old("one")}\nexport const plugin = { id: "one-card-command", name: "One" };`,
    "one-card/index.jsx": named("one"),
    "wikipedia/index.js": old("wiki"),
    "wikipedia/index.jsx": named("wiki"),
  });
  for (const id of PANELS)
    await setSettings(id, { city: "Bari", token: "s3cret-token" });
  await initSlotPlugins();
  await initPlugins();
});

beforeEach(async () => {
  await removeSettings(CARD);
  await removeSettings(PANEL);
  await setSettings(PANEL, { city: "Bari", token: "s3cret-token" });
});

afterAll(async () => {
  if (passwordBefore === undefined) delete process.env[NO_PASSWORD];
  else process.env[NO_PASSWORD] = passwordBefore;
  await folders.close();
  clearPluginSettingsCache();
});

describe("an old panel that had a card of its own", () => {
  test("its settings count in the new version, already in init", async () => {
    expect((await panel("new", CARD))?.html).toContain(
      "Bari has a token first Bari",
    );
    expect(await command("new")).toContain("Bari has a token");
    const { settings } = await card("new", CARD);
    expect(settings).toMatchObject({ city: "Bari", token: "__SET__" });
  });

  test("its place carries over", async () => {
    await setSettings(PANEL, { slotPosition: "below-results" });
    expect((await panel("new", CARD))?.position as string).toBe(
      "below-results",
    );
  });

  test("what's saved in the new card wins, also when it's empty", async () => {
    await setSettings(CARD, { city: "", token: "" });
    expect((await panel("new", CARD))?.html).toContain("<p>  first");
  });

  test("switched off, it stays off and the command works, until it gets a search type again", async () => {
    await setSettings(PANEL, { disabled: "true" });
    expect(await panel("new", CARD)).toBeUndefined();
    expect(await command("new")).toContain("Bari");
    const { settings } = await card("new", CARD);
    expect(settings.slotSearchTypes).toEqual([]);
    expect(settings.disabled).toBeUndefined();

    await save({ city: "Oslo", slotSearchTypes: [] });
    expect(await panel("new", CARD)).toBeUndefined();
    expect(await command("new")).toContain("Oslo");

    await save({ slotSearchTypes: ["web"] });
    expect((await panel("new", CARD))?.html).toContain("Oslo has a token");
  });

  test("the old version keeps its two cards", async () => {
    await reapplyStored(PANEL);
    await reapplyStored(CARD);
    expect((await panel("old", PANEL))?.html).toBe("slot Bari s3cret-token");
    expect(await command("old")).toBe("command Rome ");
    expect((await card("old", CARD)).settings.city).toBeUndefined();
    expect((await card("old", PANEL)).settings.city).toBe("Bari");
  });

  test("the saved row stays as it was", async () => {
    const before = (await stored())[PANEL];
    await save({ city: "Oslo", token: "__SET__" });
    const after = await stored();
    expect(after[PANEL]).toEqual(before);
    expect(after[CARD]).toMatchObject({ city: "Oslo", token: "s3cret-token" });
  });

  test("its secrets stay out of the log", async () => {
    const shown = await safeToLog(new Error("refused s3cret-token"));
    expect(String(shown)).not.toContain("s3cret-token");
  });

  test.each([
    ["own", "Bari"],
    ["a-command", "Bari"],
    ["a-slot-command", "Rome"],
    ["never-had-one-command", "Rome"],
    ["one-card-command", "Rome"],
    ["wikipedia-command", "Rome"],
  ])("%s starts with %s", async (id, city) => {
    expect((await panel("new", id))?.html).toContain(`<p>${city} `);
  });
});
