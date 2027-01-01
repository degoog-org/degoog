import { describe, expect, test } from "bun:test";
import { withoutScripts } from "../../../src/server/extensions/toolkit/without-scripts";
import { Grid } from "../../../src/shared/ui/components/layout/grid";
import { List } from "../../../src/shared/ui/components/layout/list";
import { Table } from "../../../src/shared/ui/components/layout/table";
import { Image } from "../../../src/shared/ui/components/primitives/image";
import { Input } from "../../../src/shared/ui/components/primitives/input";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("a slider", () => {
  const tip = (
    <Input
      type="range"
      name="tip"
      label="Tip"
      unit="%"
      min={0}
      max={200}
      value={150}
    />
  );

  test("shows its number next to the label", () => {
    expect(renderHtml(tip)).toBe(
      '<label class="degoog-field"><span class="degoog-field-label"><span class="degoog-range-text"><span>Tip</span><span aria-hidden="true"><span data-degoog-number>150</span> %</span></span></span>' +
        '<input class="degoog-range" type="range" min="0" max="200" step="1" value="150" style="--degoog-filled: 0.75" data-degoog-range name="tip"></label>',
    );
  });

  test("numbers that make no sense leave it empty", () => {
    expect(renderHtml(<Input type="range" min={5} max={5} />)).toContain(
      "--degoog-filled: 0",
    );
    expect(renderHtml(<Input type="range" value={500} />)).toContain(
      "--degoog-filled: 1",
    );
    expect(renderHtml(<Input type="range" value="1; color: red" />)).toContain(
      'style="--degoog-filled: 0"',
    );
  });

  test("starts at the lowest number without a value", () => {
    expect(renderHtml(<Input type="range" min={5} />)).toContain('value="5"');
  });

  test("is a number to type in without scripts", async () => {
    const html = await withoutScripts(renderHtml(tip));
    expect(html).toContain(
      '<input class="degoog-input" type="number" min="0" max="200"',
    );
    expect(html).not.toContain("data-degoog-number");
  });
});

describe("a search field", () => {
  test("has an icon and a cross, and no cross without scripts", async () => {
    const html = renderHtml(<Input type="search" name="find" />);
    expect(html).toContain("fa-magnifying-glass");
    expect(html).toContain('placeholder=" "');
    expect(html).toContain("data-degoog-clear");
    expect(await withoutScripts(html)).not.toContain("<button");
  });

  test("core's own has neither", () => {
    expect(renderHtml(<Input type="search" variant="settings" id="a" />)).toBe(
      '<input type="search" class="degoog-input" id="a">',
    );
  });
});

test("a file field never gets a value, browsers throw on it", () => {
  expect(
    renderHtml(
      <Input type="file" name="photo" accept="image/*" value="a.png" />,
    ),
  ).not.toContain("value");
});

describe("a round picture", () => {
  test("is as high as wide, with the first letter behind it", () => {
    const html = renderHtml(
      <Image round src="/a.png" alt="(ada) Lovelace" width={48} />,
    );
    expect(html).toStartWith(
      '<span class="degoog-image degoog-image--round" style="width: 48px; aspect-ratio: 48 / 48">',
    );
    expect(html).toEndWith(
      '<span><b role="img" aria-label="(ada) Lovelace">A</b></span></span>',
    );
  });

  test("shows a person when there's no name", () => {
    expect(renderHtml(<Image round width={48} />)).toContain("fa-user");
  });
});

describe("empty", () => {
  const nothing = '<div class="degoog-empty">No books</div>';

  test("is what a list, grid and table say with nothing in them", () => {
    expect(renderHtml(<List items={[]} empty="No books" />)).toBe(nothing);
    expect(renderHtml(<Grid empty="No books">{[]}</Grid>)).toBe(nothing);
    expect(renderHtml(<Grid empty="No books">{[null, false]}</Grid>)).toBe(
      nothing,
    );
    expect(
      renderHtml(<Table columns={["A", "B"]} empty="No books" />),
    ).toContain(`<tr><td colspan="2">${nothing}</td></tr>`);
  });

  test("waits while the grid is waiting", () => {
    expect(renderHtml(<Grid waiting={2} empty="No books" />)).not.toContain(
      "No books",
    );
  });

  test("stays away when there is something", () => {
    expect(renderHtml(<List items={["a"]} empty="No books" />)).not.toContain(
      "No books",
    );
    expect(renderHtml(<Grid empty="No books">a</Grid>)).not.toContain(
      "No books",
    );
    expect(
      renderHtml(<Table columns={["A"]} rows={[["a"]]} empty="No books" />),
    ).not.toContain("No books");
  });
});
