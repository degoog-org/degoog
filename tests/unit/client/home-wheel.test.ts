import { afterAll, beforeAll, expect, test } from "bun:test";
import { scrollSideways } from "../../../src/client/toolkit/home-wheel";

const WIDTH = 500;

class Row {
  direction = "ltr";
  private _left = 0;

  get scrollLeft(): number {
    return this._left;
  }

  set scrollLeft(left: number) {
    const [least, most] = this.direction === "rtl" ? [-WIDTH, 0] : [0, WIDTH];
    this._left = Math.min(Math.max(left, least), most);
  }

  closest(): Row {
    return this;
  }
}

const globals = globalThis as unknown as Record<string, unknown>;
const before = {
  Element: globals.Element,
  getComputedStyle: globals.getComputedStyle,
};

beforeAll(() => {
  Object.assign(globals, {
    Element: Row,
    getComputedStyle: ({ direction }: Row) => ({ direction }),
  });
});

afterAll(() => {
  Object.assign(globals, before);
});

const wheel = (row: Row, more: object): boolean => {
  let isStopped = false;
  const preventDefault = (): void => {
    isStopped = true;
  };
  scrollSideways({
    target: row,
    deltaX: 0,
    ctrlKey: false,
    preventDefault,
    ...more,
  } as unknown as WheelEvent);
  return isStopped;
};

test("the wheel moves a row, and the page goes on at its end", () => {
  const row = new Row();
  expect([wheel(row, { deltaY: -100 }), row.scrollLeft]).toEqual([false, 0]);
  expect([wheel(row, { deltaY: 400 }), row.scrollLeft]).toEqual([true, 400]);
  expect([wheel(row, { deltaY: 400 }), row.scrollLeft]).toEqual([true, WIDTH]);
  expect(wheel(row, { deltaY: 400 })).toBe(false);
});

test("right to left goes the other way", () => {
  const row = Object.assign(new Row(), { direction: "rtl" });
  expect([wheel(row, { deltaY: 400 }), row.scrollLeft]).toEqual([true, -400]);
});

test("zooming and scrolling sideways stay with the browser", () => {
  const row = new Row();
  expect([
    wheel(row, { deltaY: 400, ctrlKey: true }),
    wheel(row, { deltaY: 400, deltaX: 5 }),
    row.scrollLeft,
  ]).toEqual([false, false, 0]);
});
