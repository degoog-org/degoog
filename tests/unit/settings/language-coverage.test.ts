import { describe, expect, test } from "bun:test";
import { languageCoverage } from "../../../src/shared/settings/language-coverage";

describe("languageCoverage", () => {
  test("counts missing and blank strings against the english base", () => {
    const coverage = languageCoverage([
      { "en-US": { a: "A", b: { c: "C", d: "D" } }, it: { a: "Aa", b: { c: " " } } },
      { "en-US": { a: "A" }, it: { a: "Aa" } },
    ]);
    expect(coverage["en-US"]).toBe(100);
    expect(coverage.it).toBe(50);
    expect(coverage["de-DE"]).toBe(0);
  });

  test("leftover strings english no longer has do not raise the score", () => {
    const coverage = languageCoverage([{ "en-US": { a: "A", b: "B" }, it: { a: "Aa", old: "x", older: "y" } }]);
    expect(coverage.it).toBe(50);
  });

  test("one missing string never rounds up to 100", () => {
    const base = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`k${i}`, "x"]));
    const { k0: _dropped, ...partial } = base;
    expect(languageCoverage([{ "en-US": base, it: partial }]).it).toBe(99);
  });
});
