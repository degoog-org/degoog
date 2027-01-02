import { describe, expect, test } from "bun:test";
import { withoutScripts } from "../../../src/server/extensions/toolkit/without-scripts";
import { Card } from "../../../src/shared/ui/components/primitives/card";
import { Pattern } from "../../../src/shared/ui/components/primitives/pattern";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const PATTERN = /<svg class="degoog-card-pattern".*?<\/svg>/s;
const article = { title: "Tide tables", href: "https://a.example/1" };
const patternOf = (html: string): string | undefined =>
  html.match(PATTERN)?.[0];
const drawn = (seed: string): string => renderHtml(<Pattern seed={seed} />);

describe("a Card with a pattern", () => {
  test("shows it without a photo, and behind a photo that may fail", () => {
    const without = renderHtml(<Card pattern {...article} />);
    const withPhoto = renderHtml(<Card pattern image="/a.png" {...article} />);
    expect(patternOf(without)).toBeDefined();
    expect(without).not.toContain("<img");
    expect(patternOf(withPhoto)).toBe(patternOf(without)!);
    expect(withPhoto.indexOf("<svg")).toBeLessThan(withPhoto.indexOf("<img"));
  });

  test("takes the place of the favicon, but not of a drawn picture", () => {
    expect(
      renderHtml(<Card pattern favicon="/f.ico" {...article} />),
    ).not.toContain("degoog-card-favicon");
    const own = renderHtml(<Card pattern image={<b>A</b>} {...article} />);
    expect(own).toContain("<b>A</b>");
    expect(patternOf(own)).toBeUndefined();
  });

  test("a Card that doesn't ask for one stays as it was", () => {
    expect(renderHtml(<Card {...article} />)).not.toContain("card-picture");
    expect(
      renderHtml(<Card image="/a.png" favicon="/f.ico" {...article} />),
    ).not.toContain("<svg");
    expect(renderHtml(<Card favicon="/f.ico" {...article} />)).toContain(
      "degoog-card-favicon",
    );
  });

  test("is made from the link and the title, or from a text of its own", () => {
    const first = patternOf(renderHtml(<Card pattern {...article} />));
    expect(first).toBe(drawn(`${article.href}\n${article.title}`));
    expect(
      patternOf(renderHtml(<Card pattern {...article} title="Other" />)),
    ).not.toBe(first!);
    expect(
      patternOf(renderHtml(<Card pattern="42" {...article} title="Other" />)),
    ).toBe(drawn("42"));
  });

  test("stays on /nojs", async () => {
    const html = renderHtml(<Card pattern image="/a.png" {...article} />);
    expect(patternOf(await withoutScripts(html))).toBe(patternOf(html)!);
  });
});

describe("the pattern", () => {
  const many = Array.from({ length: 300 }, (_, n) => drawn(`article ${n}`));

  test("is the same for the same text and different for every other", () => {
    expect(new Set(many).size).toBe(many.length);
    expect(drawn("article 7")).toBe(many[7]);
  });

  test("covers the whole picture, each square once", () => {
    for (const html of many) {
      const [, columns, rows] = html.match(/viewBox="0 0 (\d+) (\d+)"/)!;
      const covered = [...html.matchAll(/M\d+ \d+h(\d+)/g)].reduce(
        (sum, [, width]) => sum + Number(width),
        0,
      );
      expect(covered).toBe(Number(columns) * Number(rows));
      expect(html).not.toContain("NaN");
    }
  });

  test("has no olive or brown in dark mode", () => {
    const hues = many.flatMap((html) =>
      [...html.matchAll(/--dark-hue: (-?\d+)/g)].map(([, hue]) => Number(hue)),
    );
    expect(Math.min(...hues)).toBeGreaterThanOrEqual(150);
    expect(Math.max(...hues)).toBeLessThanOrEqual(380);
  });
});
