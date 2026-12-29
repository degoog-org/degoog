import { describe, expect, test } from "bun:test";
import { buildThemeCssVars, type CssVarsFromSettings } from "../../../src/server/extensions/themes/css-vars";
import type { SettingField } from "../../../src/shared/settings/setting-field";

const SCHEMA: SettingField[] = [
  { key: "radius", label: "Radius", type: "range", min: "0", max: "24", default: "8" },
  { key: "accent", label: "Accent", type: "select", options: ["#1747c9", "#0b6638"] },
  { key: "font", label: "Font", type: "text" },
];
const RADIUS = { radius: { name: "--r", unit: "px" } };

describe("buildThemeCssVars", () => {
  test("turns a saved slider value into a custom property with its unit", () => {
    expect(buildThemeCssVars(RADIUS, SCHEMA, { radius: "13" })).toBe(":root{--r:13px}");
  });

  test("falls back to the default when nothing is saved or the value is not a number", () => {
    expect(buildThemeCssVars(RADIUS, SCHEMA, {})).toBe(":root{--r:8px}");
    expect(buildThemeCssVars(RADIUS, SCHEMA, { radius: "big" })).toBe(":root{--r:8px}");
  });

  test("keeps a slider value inside the range of the field", () => {
    expect(buildThemeCssVars(RADIUS, SCHEMA, { radius: "900" })).toBe(":root{--r:24px}");
  });

  test("uses the first option of a select without a default", () => {
    expect(buildThemeCssVars({ accent: "--accent" }, SCHEMA, {})).toBe(":root{--accent:#1747c9}");
  });

  test("drops values that could end the rule, close the tag or fetch something", () => {
    const attempts = ["red;}body{display:none", "</style><script>", "url(//evil.test/x)", "calc(1px", "a/*"];
    for (const font of attempts) {
      expect(buildThemeCssVars({ font: "--font" }, SCHEMA, { font })).toBe("");
    }
  });

  test("ignores names that are not custom properties", () => {
    expect(buildThemeCssVars({ radius: "color" }, SCHEMA, { radius: "4" })).toBe("");
  });

  test("reads exponents and drops numbers CSS cannot hold", () => {
    const size: SettingField[] = [{ key: "size", label: "Size", type: "number", default: "8" }];
    const target = { size: { name: "--s", unit: "px" } };
    expect(buildThemeCssVars(target, size, { size: "1e2" })).toBe(":root{--s:100px}");
    expect(buildThemeCssVars(target, size, { size: "0.0000001" })).toBe(":root{--s:1e-7px}");
    expect(buildThemeCssVars(target, size, { size: "9".repeat(400) })).toBe(":root{--s:8px}");
  });

  test("a mapping of the wrong type is skipped and the rest still works", () => {
    const mapping = { font: null, accent: 4, ...RADIUS } as unknown as CssVarsFromSettings;
    expect(buildThemeCssVars(mapping, SCHEMA, {})).toBe(":root{--r:8px}");
  });
});
