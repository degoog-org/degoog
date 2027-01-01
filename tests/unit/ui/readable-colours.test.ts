import { expect, test } from "bun:test";
import * as sass from "sass";

const SHEETS = ["style", "nojs", "toolkit"];
const HEX_IN_RGBA = /rgba?\(var\(--(?![\w-]*-rgb\))[^;]*/g;

test.each(SHEETS)("%s.scss has no colour the browser drops", (sheet) => {
  const { css } = sass.compile(`src/styles/${sheet}.scss`, {
    silenceDeprecations: ["import"],
  });
  expect(css.match(HEX_IN_RGBA) ?? []).toEqual([]);
});
