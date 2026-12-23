import { describe, expect, test } from "bun:test";
import { metaTranslator, translateSchema } from "../../src/server/extensions/extension-meta";
import type { SettingField } from "../../src/shared/settings/setting-field";
import { bootCircuit } from "../../src/server/utils/extension-support/translation-circuit";

const schema: SettingField[] = [
  { key: "apiKey", label: "API key", type: "password", description: "raw desc", placeholder: "raw ph" },
  { key: "plain", label: "Plain", type: "text" },
];

const demoT = bootCircuit({
  en: {
    "demo-plugin": {
      settings: {
        apiKey: { label: "Clé API", description: "desc fr" },
        plain: { description: "never used, field has none", placeholder: "never used either" },
      },
    },
  },
});

describe("translateSchema", () => {
  test("no translator hands back the same schema", () => {
    expect(translateSchema("demo-plugin", schema, undefined)).toBe(schema);
  });

  test("translated keys replace the raw text, untranslated keys keep it", () => {
    expect(translateSchema("demo-plugin", schema, demoT)).toEqual([
      { key: "apiKey", label: "Clé API", type: "password", description: "desc fr", placeholder: "raw ph" },
      { key: "plain", label: "Plain", type: "text" },
    ]);
  });

  test("a translated placeholder replaces the raw one", () => {
    const withPh = bootCircuit({ en: { x: { settings: { apiKey: { placeholder: "ph fr" } } } } });
    expect(translateSchema("x", schema, withPh)[0].placeholder).toBe("ph fr");
  });
});

describe("metaTranslator", () => {
  const INSTALLED = "fccview-degoog-weeb-paradise-komga-command";

  test("a store install finds the short namespace its author wrote", () => {
    const t = bootCircuit({ en: { "komga-command": { name: "Komga" } }, it: { "komga-command": { name: "Komga ma in italiano" } } });
    expect(metaTranslator(INSTALLED, t)("name", "raw")).toBe("Komga");
    expect(metaTranslator(INSTALLED, t, "it")("name", "raw")).toBe("Komga ma in italiano");
    expect(translateSchema(INSTALLED, schema, bootCircuit({ it: { "komga-command": { settings: { plain: { label: "Semplice" } } } } }), "it")[1].label).toBe("Semplice");
  });

  test("the full id wins over a shorter namespace, and the longest short one wins over the rest", () => {
    const full = bootCircuit({ en: { "komga-command": { name: "short" }, [INSTALLED]: { name: "full" } } });
    expect(metaTranslator(INSTALLED, full)("name", "raw")).toBe("full");
    const nested = bootCircuit({ en: { "komga-command": { name: "short" }, "paradise-komga-command": { name: "long" } } });
    expect(metaTranslator(INSTALLED, nested)("name", "raw")).toBe("long");
  });

  test("unrelated namespaces and missing keys keep the raw text", () => {
    const t = bootCircuit({ en: { command: { name: "wrong" }, "manga-command": { name: "wrong" }, "ga-command": { name: "wrong" } } });
    expect(metaTranslator(INSTALLED, t)("name", "raw")).toBe("raw");
    expect(metaTranslator(INSTALLED, bootCircuit({ en: { "komga-command": {} } }))("name", "raw")).toBe("raw");
    expect(metaTranslator(INSTALLED, undefined)("name", "raw")).toBe("raw");
  });

  test("a reader never gets a language they did not ask for", () => {
    const t = bootCircuit({ it: { "komga-command": { name: "Komga ma in italiano" } } });
    expect(metaTranslator(INSTALLED, t, "it-IT")("name", "raw")).toBe("Komga ma in italiano");
    expect(metaTranslator(INSTALLED, t, "en-GB")("name", "raw")).toBe("raw");
    expect(metaTranslator(INSTALLED, t)("name", "raw")).toBe("raw");
    const partial = bootCircuit({ en: { "komga-command": {} }, it: { "komga-command": { name: "Komga ma in italiano" } } });
    expect(metaTranslator(INSTALLED, partial, "en")("name", "raw")).toBe("raw");
  });

  test("a key missing in the reader's language falls back to english", () => {
    const t = bootCircuit({ en: { "komga-command": { name: "Komga" } }, it: { "komga-command": {} } });
    expect(metaTranslator(INSTALLED, t, "it")("name", "raw")).toBe("Komga");
  });
});
