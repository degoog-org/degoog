import { describe, expect, test } from "bun:test";
import { withoutScripts } from "../../../src/server/extensions/toolkit/without-scripts";
import { Chart } from "../../../src/shared/ui/components/charts/chart";
import {
  linePath,
  scaleOf,
  shownLabels,
  type ChartPoint,
} from "../../../src/shared/ui/components/charts/chart-scale";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const week: ChartPoint[] = [
  ["Mon", 10],
  ["Tue", 20],
  ["Wed", 15],
];
const named = (
  count: number,
  name = (i: number): string => `${i} Sep`,
): ChartPoint[] => Array.from({ length: count }, (_, i) => [name(i), i]);
const marksOf = (points: ChartPoint[]) => scaleOf(points, false)!.marks;

describe("the scale", () => {
  test("a line goes from the lowest to the highest, bars start at zero", () => {
    expect(scaleOf(week, false)).toMatchObject({ low: 10, high: 20 });
    expect(scaleOf(week, true)).toMatchObject({ low: 0, high: 20, zero: 0 });
    expect(
      scaleOf(
        [
          ["a", -10],
          ["b", 30],
        ],
        true,
      ),
    ).toMatchObject({ low: -10, high: 30, zero: 25 });
    expect(
      scaleOf(
        [
          ["a", -10],
          ["b", -5],
        ],
        true,
      ),
    ).toMatchObject({ low: -10, high: 0, zero: 100 });
  });

  test("one number, or the same one again, sits in the middle", () => {
    expect(
      marksOf([
        ["a", 5],
        ["b", 5],
      ]).map(({ y }) => y),
    ).toEqual([50, 50]);
  });

  test("the largest numbers there are don't break it", () => {
    expect(
      marksOf([
        ["a", -Number.MAX_VALUE],
        ["b", 0],
        ["c", Number.MAX_VALUE],
      ]).map(({ y }) => y),
    ).toEqual([0, 50, 100]);
  });

  test("what isn't a number is a gap", () => {
    const marks = marksOf([
      ["a", 1],
      ["b", null],
      ["c", ""],
      ["d", "2"],
      ["e", NaN],
      ["f", "1;color:red"],
    ]);
    expect(marks.map(({ value }) => value)).toEqual([
      1,
      null,
      null,
      2,
      null,
      null,
    ]);
    expect(linePath(marks)).toBe("M0.5 100M3.5 0");
  });
});

describe("the names below", () => {
  test("all of them when they fit", () =>
    expect(shownLabels(marksOf(week))).toEqual([0, 1, 2]));
  test("whole steps for the hours of a day", () =>
    expect(
      shownLabels(
        marksOf(named(24, (i) => `${String(i).padStart(2, "0")}:00`)),
      ),
    ).toEqual([0, 6, 12, 18]));
  test("the first and the last when there are many", () => {
    const shown = shownLabels(marksOf(named(100)));
    expect([shown[0], shown[shown.length - 1]]).toEqual([0, 99]);
  });
  test("only the ends when they're long", () =>
    expect(
      shownLabels(marksOf(named(4, (i) => `${i} quarter of the year`))),
    ).toEqual([0, 3]));
});

describe("Chart", () => {
  test("every number is in the page, next to its name", () => {
    const html = renderHtml(
      <Chart
        label="Temperature"
        points={week}
        format={(value) => `${value}°`}
      />,
    );
    for (const text of ["<b>10°</b> Mon", "<b>20°</b> Tue", "<b>15°</b> Wed"])
      expect(html).toContain(text);
    expect(html).toStartWith(
      '<figure class="degoog-chart degoog-chart--line" aria-label="Temperature">',
    );
    expect(html.match(/tabindex="0"/g)?.length).toBe(2);
  });

  test("names can't get out", () => {
    const html = renderHtml(
      <Chart
        type="bars"
        label={'"><i>'}
        points={[['<img src=x onerror="a()">', 1]]}
      />,
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<i>");
  });

  test("the numbers are in a table without scripts", async () => {
    const html = renderHtml(<Chart label="Temperature" points={week} />);
    expect(html).toContain("<noscript>");
    const open = await withoutScripts(html);
    expect(open).not.toContain("<noscript>");
    expect(open).toContain("<table>");
  });

  test("nothing to draw is nothing, or what you say", () => {
    expect(Chart({ points: [] })).toBeNull();
    expect(
      renderHtml(<Chart points={[["a", null]]} empty="No visitors" />),
    ).toBe('<div class="degoog-empty">No visitors</div>');
  });
});
