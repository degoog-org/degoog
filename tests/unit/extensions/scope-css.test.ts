import { describe, expect, test } from "bun:test";
import {
  mapSelectors,
  scopeCss,
} from "../../../src/server/extensions/toolkit/scope-css";

const GUARD = ":where([data-ext], [data-ext] *)";

const selectorOf = (selector: string): string =>
  scopeCss(`${selector} { top: 0 }`, "[data-ext]")
    .replace(" { top: 0 }", "")
    .trim();

describe("index.css only styles its own extension", () => {
  test.each([
    [".a", `.a${GUARD}`],
    [".a, .b > i", `.a${GUARD}, .b > i${GUARD}`],
    [".a:hover::before", `.a:hover${GUARD}::before`],
    [".a:after", `.a${GUARD}:after`],
    [".a ::before", `.a *${GUARD}::before`],
    ["::selection", `*${GUARD}::selection`],
    [":is(.a, .b) p", `:is(.a, .b) p${GUARD}`],
    ['[title="a, b { }"]', `[title="a, b { }"]${GUARD}`],
    [".sm\\:before", `.sm\\:before${GUARD}`],
    [':root[data-theme="dark"] .a', `:root[data-theme="dark"] .a${GUARD}`],
  ])("%s", (selector, scoped) => {
    expect(selectorOf(selector)).toBe(scoped);
  });

  test("inside @media and @supports too, and @keyframes stay as they are", () => {
    const css = scopeCss(
      `@import "x.css"; @media (width > 1px) { @supports (gap: 1px) { .a { top: 0 } } } @keyframes turn { from { top: 0 } }`,
      "[data-ext]",
    );
    expect(css).toContain(`.a${GUARD} { top: 0 }`);
    expect(css).toContain(`@import "x.css";`);
    expect(css).toContain("@keyframes turn { from { top: 0 } }");
  });

  test("rules inside a rule are left alone, they follow their parent", () => {
    expect(scopeCss(".a { &:hover { top: 0 } }", "[data-ext]").trim()).toBe(
      `.a${GUARD} { &:hover { top: 0 } }`,
    );
  });

  test.each([
    [".a {\n top: 0", "line 1: this { is never closed"],
    [".a {}\n}", "line 2: this } closes nothing"],
  ])("a stray brace names its line", (css, problem) => {
    expect(() => mapSelectors(css, (selector) => selector)).toThrow(problem);
  });
});
