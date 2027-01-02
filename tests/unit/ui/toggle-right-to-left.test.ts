import { describe, expect, test } from "bun:test";
import * as sass from "sass";

const css = sass.compile("src/styles/style.scss", {
  silenceDeprecations: ["import"],
}).css;

const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];

const leftOf = (selector: string): string | undefined =>
  rules
    .filter(([, names]) => names.trim().split(", ").includes(selector))
    .map(([, , body]) => /\bleft:\s*([^;]+);/.exec(body)?.[1])
    .find(Boolean);

describe("a switch in a language that reads from right to left", () => {
  test("starts on the right and moves to the left", () => {
    expect(leftOf(".degoog-toggle::after")).toBe("0");
    expect(leftOf(":where([dir=rtl]) .degoog-toggle::after")).toBe(
      "calc(100% - 1.5rem)",
    );
    expect(leftOf("input:checked + .degoog-toggle::after")).toBe("55%");
    expect(
      leftOf(":where([dir=rtl]) input:checked + .degoog-toggle::after"),
    ).toBe("calc(45% - 1.5rem)");
  });
});
