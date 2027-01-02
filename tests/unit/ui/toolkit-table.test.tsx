import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Table } from "../../../src/shared/ui/components/layout/table";
import { renderHtml } from "../../../src/shared/ui/tribute/html";
import type { IndexerHitRow } from "../../../src/shared/indexer";

describe("Table", () => {
  test("is a part of the page that scrolls by itself and can be reached with the keyboard", () => {
    expect(
      renderHtml(
        <Table
          label="Cities"
          class="mine"
          columns={["City", { label: "Wind", align: "end", title: "In km/h" }]}
          rows={[
            ["<Rome>", 9],
            [<b>Oslo</b>, null],
          ]}
        />,
      ),
    ).toBe(
      '<div class="degoog-table degoog-scrollbar mine" role="region" aria-label="Cities" tabindex="0"><table>' +
        '<thead><tr><th>City</th><th class="degoog-table-end" title="In km/h">Wind</th></tr></thead>' +
        '<tbody><tr><td>&lt;Rome&gt;</td><td class="degoog-table-end">9</td></tr>' +
        '<tr><td><b>Oslo</b></td><td class="degoog-table-end"></td></tr></tbody></table></div>',
    );
  });
});

const CHECK =
  '<span class="degoog-checkbox"><i class="fa-solid fa-check"></i></span></label>';
const KEY = "settings-page.indexer";

const INDEXER_TABLE =
  '<table class="degoog-manage-table"><thead><tr><th><label class="degoog-checkbox-wrap">' +
  `<input type="checkbox" id="indexer-manage-selectall" class="settings-toggle" aria-label="${KEY}.manage-select-all-aria">${CHECK}</th>` +
  ["query", "type", "title", "score"]
    .map((name) => `<th data-col="${name}">${KEY}.manage-col-${name}</th>`)
    .join("") +
  '<th data-col="actions"></th></tr></thead><tbody id="indexer-manage-tbody"></tbody></table>';

const INDEXER_ROW =
  '<tr><td><label class="degoog-checkbox-wrap"><input type="checkbox" class="indexer-manage-check settings-toggle" value="7" data-type="web"' +
  ` aria-label="${KEY}.manage-select-row-aria">${CHECK}</td><td>cats &amp; dogs</td><td>web</td>` +
  '<td><a href="https://a.example/" target="_blank" rel="noopener noreferrer">Cats</a></td><td class="degoog-manage-score">1.50</td>' +
  '<td><button type="button" class="degoog-icon-btn indexer-manage-del" data-id="7" data-type="web"' +
  ` aria-label="${KEY}.manage-delete"><i class="fa-solid fa-trash"></i></button></td></tr>`;

describe("the indexer's table in Settings", () => {
  const before = globalThis.window;
  beforeAll(() => {
    globalThis.window = {
      scopedT: () => (key: string) => key,
    } as unknown as typeof window;
  });
  afterAll(() => {
    globalThis.window = before;
  });

  test("prints what it printed before it was a Table", async () => {
    const { ManageBody } =
      await import("../../../src/client/settings/indexer/modals/manage-body");
    expect(renderHtml(<ManageBody types={["web"]} />)).toContain(INDEXER_TABLE);
  });

  test("and so do its rows", async () => {
    const { ManageRow } =
      await import("../../../src/client/settings/indexer/modals/manage-row");
    const row = {
      id: 7,
      engine_type: "web",
      query_norm: "cats & dogs",
      url: "https://a.example/",
      title: "Cats",
      score: 1.5,
    };
    expect(renderHtml(<ManageRow row={row as IndexerHitRow} />)).toBe(
      INDEXER_ROW,
    );
  });
});
