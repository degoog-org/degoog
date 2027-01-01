import { afterAll, beforeAll, expect, test } from "bun:test";
import { pickTab, stepTab } from "../../../src/client/utils/dom/switch-tabs";

class Tab {
  parentElement?: { children: Tab[] };
  tabIndex = -1;
  isActive = false;
  isFocused = false;
  attributes: Record<string, string>;
  classList = {
    toggle: (_name: string, isOn: boolean): void => {
      this.isActive = isOn;
    },
  };

  constructor(name: string) {
    this.attributes = { "aria-controls": name };
  }

  closest(): Tab | null {
    return this.parentElement ? this : null;
  }

  getAttribute(name: string): string {
    return this.attributes[name];
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  focus(): void {
    this.isFocused = true;
  }
}

const NAMES = ["a", "b", "c"];
const globals = globalThis as unknown as Record<string, unknown>;
const before = {
  Element: globals.Element,
  document: globals.document,
  getComputedStyle: globals.getComputedStyle,
};
let panels: Record<string, { hidden: boolean }>;
let direction = "ltr";

beforeAll(() => {
  Object.assign(globals, {
    Element: Tab,
    document: { getElementById: (id: string) => panels[id] },
    getComputedStyle: () => ({ direction }),
  });
});

afterAll(() => {
  Object.assign(globals, before);
});

const openTabs = (): Tab[] => {
  const tabs = NAMES.map((name) => new Tab(name));
  for (const tab of tabs) tab.parentElement = { children: tabs };
  panels = Object.fromEntries(
    NAMES.map((name) => [name, { hidden: name !== "a" }]),
  );
  return tabs;
};

const shown = (): string[] => NAMES.filter((name) => !panels[name].hidden);

const press = (target: Tab, key: string, more: object = {}): boolean => {
  let isStopped = false;
  const preventDefault = (): void => {
    isStopped = true;
  };
  stepTab({ target, key, preventDefault, ...more } as unknown as KeyboardEvent);
  return isStopped;
};

test("a click opens one tab and its panel, and closes the others", () => {
  const tabs = openTabs();
  pickTab({ target: tabs[1] } as unknown as Event);
  expect(shown()).toEqual(["b"]);
  expect(tabs.map(({ isActive }) => isActive)).toEqual([false, true, false]);
  expect(tabs.map(({ attributes }) => attributes["aria-selected"])).toEqual([
    "false",
    "true",
    "false",
  ]);
  expect(tabs.map(({ tabIndex }) => tabIndex)).toEqual([-1, 0, -1]);
});

test("the arrow keys go round, and follow the reading direction", () => {
  const tabs = openTabs();
  expect(press(tabs[0], "ArrowLeft")).toBe(true);
  expect(shown()).toEqual(["c"]);
  expect(tabs[2].isFocused).toBe(true);
  direction = "rtl";
  press(tabs[2], "ArrowLeft");
  direction = "ltr";
  expect(shown()).toEqual(["a"]);
});

test("other keys, shortcuts and clicks outside tabs are left alone", () => {
  const tabs = openTabs();
  expect(press(tabs[0], "Enter")).toBe(false);
  expect(press(tabs[0], "ArrowRight", { altKey: true })).toBe(false);
  expect(press(new Tab("b"), "ArrowRight")).toBe(false);
  pickTab({ target: new Tab("b") } as unknown as Event);
  expect(shown()).toEqual(["a"]);
});
