import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getSlotExtensionMeta,
  initSlotPlugins,
} from "../../src/server/extensions/slots/registry";
import extensionsRouter from "../../src/server/routes/extensions/extensions";
import type { ExtensionMeta } from "../../src/server/types/extension";

const SLOT_SOURCE = `export const slot = {
  name: "Demo",
  description: "Demo slot",
  position: "above-results",
  settingsSchema: [
    { key: "apiKey", label: "API key", type: "text", description: "Your key", placeholder: "abc" },
    { key: "untranslated", label: "Kept as is", type: "text" },
  ],
  trigger: () => true,
  execute: async () => ({ html: "" }),
};
`;

const LOCALE = {
  "demo-slot": {
    name: "Demo tradotto",
    description: "Slot di prova",
    settings: {
      apiKey: {
        label: "Chiave API",
        description: "La tua chiave",
        placeholder: "xyz",
      },
    },
  },
};

const STORE_FOLDER = "fccview-store-demo";
const STORE_ID = `${STORE_FOLDER}-slot`;
const LOCALE_EN = {
  "demo-slot": {
    name: "Demo in english",
    settings: { apiKey: { label: "English API key" } },
  },
};

const listedSlot = async (lang: string): Promise<ExtensionMeta | undefined> => {
  const res = await extensionsRouter.request("http://localhost/api/extensions?type=plugin", {
    headers: { "Accept-Language": lang },
  });
  const { plugins } = (await res.json()) as { plugins: ExtensionMeta[] };
  return plugins.find((m) => m.id === STORE_ID);
};

describe("slot extension meta translation", () => {
  let dir = "";
  const orig = process.env.DEGOOG_PLUGINS_DIR;
  const forced = process.env.DEGOOG_I18N;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "degoog-slot-t-"));
    const plugin = join(dir, "demo");
    await mkdir(join(plugin, "locales"), { recursive: true });
    await writeFile(join(plugin, "index.js"), SLOT_SOURCE);
    await writeFile(join(plugin, "locales", "en.json"), JSON.stringify(LOCALE));
    const installed = join(dir, STORE_FOLDER);
    await mkdir(join(installed, "locales"), { recursive: true });
    await writeFile(join(installed, "index.js"), SLOT_SOURCE);
    await writeFile(join(installed, "locales", "en.json"), JSON.stringify(LOCALE_EN));
    await writeFile(join(installed, "locales", "it.json"), JSON.stringify(LOCALE));
    process.env.DEGOOG_PLUGINS_DIR = dir;
    delete process.env.DEGOOG_I18N;
    await initSlotPlugins();
  });

  afterAll(async () => {
    if (orig !== undefined) process.env.DEGOOG_PLUGINS_DIR = orig;
    else delete process.env.DEGOOG_PLUGINS_DIR;
    if (forced !== undefined) process.env.DEGOOG_I18N = forced;
    await rm(dir, { recursive: true, force: true });
  });

  test("translates a slot's own name, description and settings from its locales", async () => {
    const meta = (await getSlotExtensionMeta()).find((m) => m.id === "demo-slot");
    expect(meta).toBeDefined();
    expect(meta!.displayName).toBe("Demo tradotto");
    expect(meta!.description).toBe("Slot di prova");
    const apiKey = meta!.settingsSchema.find((f) => f.key === "apiKey");
    expect(apiKey?.label).toBe("Chiave API");
    expect(apiKey?.description).toBe("La tua chiave");
    expect(apiKey?.placeholder).toBe("xyz");
    const kept = meta!.settingsSchema.find((f) => f.key === "untranslated");
    expect(kept?.label).toBe("Kept as is");
  });

  test("a store installed slot is listed in the reader's language", async () => {
    const italian = await listedSlot("it-IT,it;q=0.9");
    expect(italian?.displayName).toBe("Demo tradotto");
    expect(italian?.description).toBe("Slot di prova");
    const field = italian?.settingsSchema.find((f) => f.key === "apiKey");
    expect(field?.label).toBe("Chiave API");
    expect(field?.placeholder).toBe("xyz");

    const english = await listedSlot("en-US");
    expect(english?.displayName).toBe("Demo in english");
    expect(english?.description).toBe("Demo slot");
    expect(english?.settingsSchema.find((f) => f.key === "apiKey")?.label).toBe("English API key");
  });
});
