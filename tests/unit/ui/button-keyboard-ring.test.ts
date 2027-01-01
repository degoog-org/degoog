import { expect, test } from "bun:test";
import { compile } from "sass";

const css = compile("src/styles/style.scss", {
  silenceDeprecations: ["import"],
}).css;

const ruleOf = (selector: string): string =>
  css.split("}").find((rule) =>
    rule
      .split("{")[0]
      .split(",")
      .some((name) => name.trim() === `${selector}:where(:focus-visible)`),
  ) ?? "";

test.each([
  ".tools-toggle",
  ".settings-icon-btn",
  ".degoog-result--actions-toggle",
  ".header-link",
])("%s shows a ring for the keyboard", (selector) => {
  expect(ruleOf(selector)).toContain("outline: 0.125rem solid");
});

test.each([".tools-toggle", ".degoog-menu-item", ".degoog-accordion-toggle"])(
  "%s has it inside, where nothing cuts it off",
  (selector) => {
    expect(ruleOf(selector)).toContain("outline-offset: -0.125rem");
  },
);

test("the search bar looks as it always did, its buttons have no ring", () => {
  expect(ruleOf(".search-bar-action-btn")).toBe("");
  expect(ruleOf(".degoog-search-image-chip-remove")).toBe("");
  expect(css).toMatch(
    /:where\(\.search-bar, \.results-search-bar\) \.degoog-icon-btn:where\(:focus-visible\)[^}]*outline: none/,
  );
});

test("a theme's own ring wins, the rule weighs no more than one class", () => {
  expect(css).not.toMatch(/\.tools-toggle:focus-visible/);
});
