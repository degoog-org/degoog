import { describe, expect, test } from "bun:test";
import { edgesOf } from "../../../src/client/ui-kit/fade-edges";
import { pickHint } from "../../../src/client/ui-kit/fit-text";
import { seatMenu } from "../../../src/client/ui-kit/keep-on-screen";
import { fixedRow, rowSpan } from "../../../src/client/ui-kit/pack";
import { shiftFor } from "../../../src/client/ui-kit/reveal";

describe("edgesOf", () => {
  test("fades only the sides that hide something", () => {
    expect(edgesOf(0, 100, 300, 24)).toEqual({ start: 0, end: 24 });
    expect(edgesOf(100, 100, 300, 24)).toEqual({ start: 24, end: 24 });
    expect(edgesOf(200, 100, 300, 24)).toEqual({ start: 24, end: 0 });
    expect(edgesOf(0, 100, 100, 24)).toEqual({ start: 0, end: 0 });
  });

  test("reads the negative scroll position of a right to left row", () => {
    expect(edgesOf(-200, 100, 300, 24)).toEqual({ start: 24, end: 0 });
  });
});

describe("seatMenu", () => {
  const options = { gap: 12, min: 112, flip: true };
  const area = { top: 0, bottom: 800 };

  test("stays below when it fits and reports the room", () => {
    expect(seatMenu({ top: 200, height: 300 }, area, 40, options)).toEqual({ above: false, room: 588 });
  });

  test("goes above when only that side has room", () => {
    expect(seatMenu({ top: 700, height: 300 }, area, 40, options)).toEqual({ above: true, room: 648 });
  });

  test("never gets smaller than the minimum", () => {
    expect(seatMenu({ top: 780, height: 900 }, area, 40, options)).toEqual({ above: false, room: 112 });
  });
});

describe("shiftFor", () => {
  const box = { start: 100, end: 300 };

  test("does not move what is already in view", () => {
    expect(shiftFor({ start: 150, end: 200 }, box, "nearest", 10)).toBe(0);
  });

  test("moves by the part that sticks out, plus the gap", () => {
    expect(shiftFor({ start: 290, end: 340 }, box, "nearest", 10)).toBe(50);
    expect(shiftFor({ start: 60, end: 90 }, box, "nearest", 10)).toBe(-50);
  });

  test("centres on request", () => {
    expect(shiftFor({ start: 300, end: 340 }, box, "center", 0)).toBe(120);
  });
});

describe("pickHint", () => {
  test("takes the longest hint that fits, or none", () => {
    const upTo = (max: number) => (hint: string) => hint.length <= max;
    expect(pickHint(["Search with this picture", "Refine"], upTo(30))).toBe("Search with this picture");
    expect(pickHint(["Search with this picture", "Refine"], upTo(8))).toBe("Refine");
    expect(pickHint(["Search with this picture", "Refine"], upTo(2))).toBeNull();
  });
});

describe("rowSpan", () => {
  test("rounds up so a card never overlaps the next one", () => {
    expect(rowSpan(100.2, 12, 1)).toBe(113);
    expect(rowSpan(100, 12, 4)).toBe(28);
    expect(rowSpan(0, 0, 4)).toBe(1);
  });
});

describe("fixedRow", () => {
  test("a grid with automatic rows is left alone", () => {
    expect(fixedRow("4px")).toBe(4);
    expect(fixedRow("auto")).toBe(0);
    expect(fixedRow("minmax(10px, auto)")).toBe(0);
    expect(fixedRow("0px")).toBe(0);
  });
});
