import { describe, expect, test } from "bun:test";
import {
  rewriteThemePaths,
  spellOutImports,
} from "../../src/server/utils/extension-support/extension-id";

const ID = "fccview-store-satan-theme";
const BASE = `/themes/${ID}`;

const rewrite = (css: string): string => rewriteThemePaths(css, ID);

describe("rewriteThemePaths", () => {
  test("relative references point at the theme folder whatever the quotes", () => {
    expect(rewrite(`url("fonts/a.woff2")`)).toBe(`url("${BASE}/fonts/a.woff2")`);
    expect(rewrite(`url('images/a.webp')`)).toBe(`url('${BASE}/images/a.webp')`);
    expect(rewrite(`url( images/a.webp )`)).toBe(`url(${BASE}/images/a.webp)`);
    expect(rewrite(`url(__THEME_PATH__/a.svg)`)).toBe(`url(${BASE}/a.svg)`);
  });

  test("a sub-path instance gets its prefix on every theme file, once", () => {
    const css = `a{b:url("fonts/a.woff2")}c{d:url(__THEME_PATH__/a.svg)}e{f:url(/themes/other/a.png)}`;
    expect(rewriteThemePaths(css, ID, "/degoog")).toBe(
      `a{b:url("/degoog${BASE}/fonts/a.woff2")}c{d:url(/degoog${BASE}/a.svg)}e{f:url(/degoog${BASE}/a.png)}`,
    );
  });

  test("a sub-path called /themes is not mistaken for a theme folder", () => {
    const css = `a{b:url(__THEME_PATH__/a.svg)}c{d:url("fonts/a.woff2")}e{f:url(/themes/other/a.png)}`;
    expect(rewriteThemePaths(css, ID, "/themes")).toBe(
      `a{b:url(/themes${BASE}/a.svg)}c{d:url("/themes${BASE}/fonts/a.woff2")}e{f:url(/themes${BASE}/a.png)}`,
    );
  });

  test("absolute references are left alone", () => {
    const css = `a{b:url("https://example.com/a.png")}c{d:url(/public/a.png)}`;
    expect(rewrite(css)).toBe(css);
  });

  test.each([`url(#n)`, `url("#n")`, `url('#n')`, `url( #n )`, `<path fill="url(#grad)"/>`])(
    "fragment reference survives: %s",
    (css) => {
      expect(rewrite(css)).toBe(css);
    },
  );

  test.each([
    `url("data:image/svg+xml,%3Csvg%3E%3Crect filter='url(%23n)'/%3E%3C/svg%3E")`,
    `url("data:image/svg+xml,%3Csvg%3E%3Crect filter='url(#n)'/%3E%3C/svg%3E")`,
    `url('data:image/svg+xml,%3Csvg%3E%3Crect filter="url(%23n)"/%3E%3C/svg%3E')`,
    `url("data:image/svg+xml,%3Csvg%3E%3Crect filter=\\"url(%23n)\\"/%3E%3C/svg%3E")`,
    `url(data:image/svg+xml,%3Csvg%3E%3Crect filter='url(%23n)' mask='url(%23m)'/%3E%3C/svg%3E)`,
    `url(data:image/svg+xml,%3Csvg%3E%3Crect%20filter=%22url\\(%23n\\)%22/%3E%3C/svg%3E)`,
    `url("data:image/svg+xml,%3Csvg%3E%3Crect filter='url%28%23n%29'/%3E%3C/svg%3E")`,
    `url( "data:image/svg+xml,%3Csvg%3E%3Crect filter='url(%23n)'/%3E%3C/svg%3E" )`,
    `url(data:image/webp;base64,UklGRh==)`,
  ])("data uri survives byte for byte: %s", (uri) => {
    const css = `a{background:${uri}, url("images/a.webp")}\nb{background:url(images/b.webp)}`;
    expect(rewrite(css)).toBe(
      `a{background:${uri}, url("${BASE}/images/a.webp")}\nb{background:url(${BASE}/images/b.webp)}`,
    );
  });

  test("a data uri that never closes does not choke on its spaces", () => {
    const css = `url(data:image/png;base64,A${" ".repeat(100_000)};`;
    const start = performance.now();
    expect(rewrite(css)).toBe(css);
    expect(performance.now() - start).toBeLessThan(500);
  });

  test("spaces after an unquoted data uri change nothing", () => {
    expect(rewrite("url( data:image/webp;base64,AA  ) url(a.webp)")).toBe(
      `url( data:image/webp;base64,AA  ) url(${BASE}/a.webp)`,
    );
  });

  test("a huge data uri does not choke the rewrite", () => {
    const uri = `url("data:image/webp;base64,${"A".repeat(4_000_000)}")`;
    expect(rewrite(`${uri} url(a.webp)`)).toBe(`${uri} url(${BASE}/a.webp)`);
  });
});

describe("the short form of @import", () => {
  const main = (css: string): string => rewrite(spellOutImports(css));

  test.each([
    [`@import "plugins/a.css";`, `@import url("${BASE}/plugins/a.css");`],
    [`@import './plugins/a.css';`, `@import url('${BASE}/./plugins/a.css');`],
    [`@import"a.css";`, `@import url("${BASE}/a.css");`],
    [
      `@import "a.css" layer(plugins) screen;`,
      `@import url("${BASE}/a.css") layer(plugins) screen;`,
    ],
  ])("%s finds the file in the theme folder", (css, expected) => {
    expect(main(css)).toBe(expected);
  });

  test("an address elsewhere still goes there", () => {
    expect(main(`@import "https://example.com/a.css";`)).toBe(
      `@import url("https://example.com/a.css");`,
    );
    expect(main(`@import "/public/a.css";`)).toBe(
      `@import url("/public/a.css");`,
    );
  });

  test.each([
    `@import url("a.css");`,
    `@import url(a.css) screen;`,
    `a{background:url("data:image/svg+xml,%3Cstyle%3E@import 'a.css'%3C/style%3E")}`,
  ])("nothing else changes: %s", (css) => {
    expect(spellOutImports(css)).toBe(css);
  });
});
