import { describe, expect, test } from "bun:test";
import * as sass from "sass";

const css = sass.compile("src/styles/style.scss", {
  silenceDeprecations: ["import"],
}).css;

const hovers = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)]
  .flatMap(([, names]) => names.trim().split(/,\s+/))
  .filter((name) => /^\.degoog-btn(--[a-z]+)?[^ ]*:hover/.test(name));

describe("pointing at a disabled button", () => {
  test("no look of the button changes", () => {
    expect(hovers.length).toBeGreaterThan(3);
    expect(hovers.filter((name) => !name.includes(":not(:disabled)"))).toEqual(
      [],
    );
  });

  test("themes can still change the hover as easily as before", () => {
    expect(hovers).toContain(".degoog-btn:where(:not(:disabled)):hover");
  });
});
