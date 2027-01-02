import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Loading } from "../../../src/shared/ui/components/feedback/loading";
import { Progress } from "../../../src/shared/ui/components/feedback/progress";
import { ProgressBar } from "../../../src/shared/ui/components/feedback/progress-bar";
import { Facts } from "../../../src/shared/ui/components/layout/facts";
import { renderHtml } from "../../../src/shared/ui/tribute/html";
import { renderInfo } from "../../../src/server/extensions/commands/builtins/ip/render";

const LINE = '<div class="skeleton-line skeleton-line--snippet"></div>';
const SHORT = '<div class="skeleton-line skeleton-line--snippet-short"></div>';
const DOTS =
  '<div class="loading-dots"><span></span><span></span><span></span></div>';

describe("Loading", () => {
  test("is dots, and silent without a name", () => {
    expect(renderHtml(<Loading />)).toBe(
      `<div class="degoog-loading" aria-hidden="true">${DOTS}</div>`,
    );
  });

  test("is as many lines as you ask for, the last one shorter", () => {
    expect(
      renderHtml(<Loading lines={3} label="<Weather>" class="mine" />),
    ).toBe(
      `<div class="degoog-loading mine" role="status" aria-label="&lt;Weather&gt;">${LINE}${LINE}${SHORT}</div>`,
    );
    expect(renderHtml(<Loading lines={1} />)).toContain(`>${LINE}</div>`);
  });
});

describe("Facts", () => {
  test("is a list of labels with their values, escaped", () => {
    expect(
      renderHtml(
        <Facts
          class="mine"
          items={[
            ["Director", "<Hayao>"],
            [<b>Length</b>, 0],
          ]}
        />,
      ),
    ).toBe(
      '<dl class="degoog-facts mine"><div><dt>Director</dt><dd>&lt;Hayao&gt;</dd></div><div><dt><b>Length</b></dt><dd>0</dd></div></dl>',
    );
  });

  test("leaves out what has no value, and itself when nothing is left", () => {
    const empty: [string, undefined | null | string | boolean][] = [
      ["a", undefined],
      ["b", null],
      ["c", ""],
      ["d", false],
    ];
    expect(renderHtml(<Facts items={[...empty, ["e", "1"]]} />)).toBe(
      '<dl class="degoog-facts"><div><dt>e</dt><dd>1</dd></div></dl>',
    );
    expect(
      renderHtml(
        <div>
          <Facts items={empty} />
        </div>,
      ),
    ).toBe("<div></div>");
  });
});

describe("Progress", () => {
  test("says its name once, and what you add to it", () => {
    expect(
      renderHtml(
        <Progress label="Importing <b>" value={2} max={8} class="mine">
          2 of 8
        </Progress>,
      ),
    ).toBe(
      '<div class="degoog-progress-block mine"><div class="degoog-progress" role="progressbar" aria-label="Importing &lt;b&gt;"' +
        ' aria-valuemin="0" aria-valuemax="100" aria-valuenow="25"><div class="degoog-progress-fill" style="width: 25%"></div></div>' +
        '<span class="degoog-progress-label"><span aria-hidden="true">Importing &lt;b&gt;</span><span>2 of 8</span></span></div>',
    );
  });

  test.each([
    [140, 100],
    [-5, 0],
    [NaN, 0],
    ["1px; position: fixed", 0],
  ])("%p is %p percent", (value, percent) => {
    const html = renderHtml(<Progress label="a" value={value as number} />);
    expect(html).toContain(`aria-valuenow="${percent}"`);
    expect(html).not.toContain("position");
  });

  test("a max of nothing is no progress", () => {
    expect(renderHtml(<Progress label="a" value={4} max={0} />)).toContain(
      'aria-valuenow="0"',
    );
  });
});

describe("where core used to draw them by hand", () => {
  const before = globalThis.window;
  beforeAll(() => {
    globalThis.window = {
      scopedT: () => (key: string) => key,
    } as unknown as typeof window;
  });
  afterAll(() => {
    globalThis.window = before;
  });

  test("!ip prints the same", () => {
    expect(
      renderInfo([
        ["City", "<Rome>"],
        ["ISP", ""],
      ]),
    ).toBe(
      '<div class="command-ip-info"><div class="ip-row"><span class="ip-label">City</span><span class="ip-value">&lt;Rome&gt;</span></div>' +
        '<div class="ip-row"><span class="ip-label">ISP</span><span class="ip-value"></span></div></div>',
    );
  });

  test("the indexer's numbers print the same", async () => {
    const { StatsBlock } =
      await import("../../../src/client/settings/indexer/shell/stats-block");
    const html = renderHtml(<StatsBlock />);
    const stat = (key: string, id: string, initial: string): string =>
      `<div><dt>settings-page.indexer.${key}</dt><dd id="indexer-stat-${id}">${initial}</dd></div>`;
    expect(html).toContain(
      `<dl class="settings-stats">${stat("total-hits", "hits", "0")}${stat("total-urls", "urls", "0")}` +
        `${stat("total-queries", "queries", "0")}${stat("db-size", "size", "0 B")}</dl>`,
    );
    expect(html).toContain(
      '<dl id="indexer-by-type" class="settings-type-counts"></dl>',
    );
  });

  test("the indexer's import bar prints the same", () => {
    expect(renderHtml(<ProgressBar />)).toBe(
      '<div class="degoog-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
        '<div class="degoog-progress-fill"></div></div><span class="degoog-progress-label"></span>',
    );
  });
});
