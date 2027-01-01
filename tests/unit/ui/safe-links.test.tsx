import { expect, test } from "bun:test";
import { dropUnsafeLinks } from "../../../src/shared/ui/toolkit/safe-links";
import { jsx } from "../../../src/shared/ui/jsx-runtime";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const CODE = "javascript:alert(1)";

const clean = (
  tag: string,
  props: Record<string, unknown>,
): { html: string; told: string[] } => {
  const node = jsx("p", { children: jsx(tag, props as never) });
  const told: string[] = [];
  dropUnsafeLinks([node], (text) => told.push(text));
  return { html: renderHtml(node), told };
};

test.each([
  ["a", "href", CODE],
  ["a", "HREF", CODE],
  ["A", "href", CODE],
  ["area", "href", CODE],
  ["a", "xlink:href", CODE],
  ["form", "action", CODE],
  ["button", "formaction", CODE],
  ["input", "formaction", CODE],
  ["iframe", "src", CODE],
  ["object", "data", CODE],
  ["a", "href", " \u0001JaVa\tscr\nipt:alert(1)"],
  ["a", "href", [CODE]],
  ["a", "href", "vbscript:a"],
  ["a", "href", "data:text/html,<script>alert(1)</script>"],
  ["a", "href", "blob:https://degoog.example/1"],
  ["a", "href", "file:///etc/passwd"],
])("<%s %s> leaves out %p", (tag, name, address) => {
  const { html, told } = clean(tag, { class: "b", [name]: address });
  expect(html).toStartWith(`<p><${tag} class="b">`);
  expect(told).toEqual([
    `the ${name.toLowerCase()} of a <${tag.toLowerCase()}> is left out, because it runs code or opens a file`,
  ]);
});

test.each([
  ["a", { href: "https://far.example/?q=javascript:1" }],
  ["a", { href: "/search?q=a" }],
  ["a", { href: "#top" }],
  ["a", { href: "" }],
  ["a", { href: "obsidian://open?vault=a" }],
  ["a", { href: "mailto:a@far.example" }],
  ["a", { href: "magnet:?xt=1" }],
  ["a", { href: "data:text/csv,a", download: "a.csv" }],
  ["a", { href: "blob:https://degoog.example/1", download: true }],
  ["image", { href: "data:image/png;base64,aaaa" }],
  ["img", { src: "data:image/png;base64,aaaa" }],
  ["iframe", { src: "blob:https://degoog.example/1" }],
  ["form", { action: "/save" }],
])("<%s> keeps %p", (tag, props) => {
  const { html, told } = clean(tag, props);
  expect(html).toBe(
    renderHtml(jsx("p", { children: jsx(tag, props as never) })),
  );
  expect(told).toEqual([]);
});

test("a download can't run code either", () => {
  expect(clean("a", { href: CODE, download: "a" }).html).toBe(
    `<p><a download="a"></a></p>`,
  );
  expect(clean("a", { href: "data:text/html,a", download: false }).html).toBe(
    "<p><a></a></p>",
  );
});
