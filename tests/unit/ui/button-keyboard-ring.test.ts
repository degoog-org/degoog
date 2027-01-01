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
  ".search-bar-action-btn",
])("%s shows a ring for the keyboard", (selector) => {
  expect(ruleOf(selector)).toContain("outline: 0.125rem solid");
});

test.each([".tools-toggle", ".degoog-menu-item", ".degoog-accordion-toggle"])(
  "%s has it inside, where nothing cuts it off",
  (selector) => {
    expect(ruleOf(selector)).toContain("outline-offset: -0.125rem");
  },
);

test("a theme's own ring wins, the rule weighs no more than one class", () => {
  expect(css).not.toMatch(/\.tools-toggle:focus-visible/);
});
