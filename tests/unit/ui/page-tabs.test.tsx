import { expect, test } from "bun:test";
import { toNode } from "../../../src/server/extensions/toolkit/nodes";
import type { ToolkitContext } from "../../../src/server/extensions/toolkit/types";
import { Tabs } from "../../../src/shared/ui/components/navigation/tabs";
import { expand, jsx } from "../../../src/shared/ui/toolkit/part";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const FILMS = [
  { label: "Alien", value: "alien", content: <p>in space</p> },
  { label: "Heat", value: "heat", content: <p>in LA</p> },
];
const HOURS = [
  { value: "24h", label: "24h", href: "?q=24h" },
  { value: "7d", label: "7d", href: "?q=7d" },
];

const _open = (html: string): string[] =>
  [...html.matchAll(/role="tabpanel"([^>]*)>(.*?)<\/div>/g)]
    .filter(([, own]) => !own.includes("hidden"))
    .map(([, , text]) => text);

test("the first tab is open, or the one in value", () => {
  expect(_open(renderHtml(<Tabs label="Films" tabs={FILMS} />))).toEqual([
    "<p>in space</p>",
  ]);
  expect(
    _open(renderHtml(<Tabs label="Films" tabs={FILMS} value="heat" />)),
  ).toEqual(["<p>in LA</p>"]);
  expect(
    _open(renderHtml(<Tabs label="Films" tabs={FILMS} value="gone" />)),
  ).toEqual(["<p>in space</p>"]);
});

test("every tab names its own panel, also with the same tabs twice", () => {
  const shown = renderHtml(
    <>
      <Tabs label="Films" tabs={FILMS} />
      <Tabs label="Films" tabs={FILMS} />
    </>,
  );
  const panels = [...shown.matchAll(/role="tabpanel" id="([^"]+)"/g)].map(
    ([, id]) => id,
  );
  expect(
    [...shown.matchAll(/aria-controls="([^"]+)"/g)].map(([, id]) => id),
  ).toEqual(panels);
  expect(new Set(panels).size).toBe(4);
});

test("without scripts all of them show, each under its label", () => {
  expect(
    renderHtml(Tabs({ label: "Films", tabs: FILMS }, { nojs: true })),
  ).toBe(
    '<section class="degoog-tab-section"><h3>Alien</h3><p>in space</p></section>' +
      '<section class="degoog-tab-section"><h3>Heat</h3><p>in LA</p></section>',
  );
});

test("with addresses it's a row of links, and only the open one is the current page", () => {
  expect(renderHtml(<Tabs label="Period" tabs={HOURS} value="7d" />)).toBe(
    `<nav class="degoog-tabs" aria-label="Period"><a class="degoog-tab" href="?q=24h">24h</a>` +
      `<a class="degoog-tab active" href="?q=7d" aria-current="page">7d</a></nav>`,
  );
  expect(renderHtml(<Tabs label="Period" tabs={HOURS} />)).not.toContain(
    "active",
  );
});

test("an extension's own components open inside a tab, on the server and in the browser", async () => {
  const Film = ({ name }: { name?: string }) => jsx("b", { children: name });
  const tabs = [
    { label: "One", content: jsx(Film, { name: "Alien" }) },
    { label: "Two", content: [jsx(Film, { name: "Heat" }), " and more"] },
  ];
  const films = jsx(Tabs as never, { label: "Films", tabs } as never);
  const onServer = renderHtml(
    await toNode(films, { pluginId: "films" } as ToolkitContext),
  );
  const inBrowser = renderHtml(expand(films, {}) as JSX.Element);
  for (const shown of [onServer, inBrowser]) {
    expect(shown).toContain("<b>Alien</b></div>");
    expect(shown).toContain("<b>Heat</b> and more</div>");
  }
});

test("an address that runs code never gets into a link", () => {
  const tabs = [
    "javascript:alert(1)",
    " java\nscript:alert(1)",
    "https://films.example/?a=1",
  ].map((href) => ({ label: "x", href }));
  const shown = [
    ...renderHtml(<Tabs label="Films" tabs={tabs} />).matchAll(
      /href="([^"]*)"/g,
    ),
  ].map(([, href]) => href);
  expect(shown).toEqual(["", "", "https://films.example/?a=1"]);
});

test("a component in a list inside a list opens too", async () => {
  const Row = ({ name }: { name?: string }) => jsx("li", { children: name });
  const content = [undefined, [jsx(Row, { name: "Alien" })]];
  const films = jsx(
    Tabs as never,
    { label: "Films", tabs: [{ label: "All", content }] } as never,
  );
  expect(
    renderHtml(await toNode(films, { pluginId: "films" } as ToolkitContext)),
  ).toContain("<li>Alien</li></div>");
  expect(renderHtml(expand(films, {}) as JSX.Element)).toContain(
    "<li>Alien</li></div>",
  );
});
