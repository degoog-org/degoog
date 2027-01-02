import { describe, expect, test } from "bun:test";
import { makePressable, PRESS_ATTR, pressFromKey } from "../../../src/client/utils/dom/press-keys";

const _element = (given: Record<string, string> = {}) => {
  const attributes = new Map(Object.entries(given));
  return {
    attributes,
    clicks: 0,
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    click() {
      this.clicks += 1;
    },
  };
};

const _press = (target: ReturnType<typeof _element>, key: string, extra = {}): boolean => {
  let prevented = false;
  pressFromKey({
    key,
    target,
    preventDefault: () => {
      prevented = true;
    },
    ...extra,
  } as unknown as KeyboardEvent);
  return prevented;
};

describe("press keys", () => {
  test("makes an element reachable without touching what a theme already set", () => {
    const el = _element({ role: "tab", tabindex: "-1" });
    makePressable(el as unknown as HTMLElement, "button", "Cats");
    expect(Object.fromEntries(el.attributes)).toEqual({
      role: "tab",
      tabindex: "-1",
      [PRESS_ATTR]: "",
      "aria-label": "Cats",
    });
  });

  test("Enter and Space click it", () => {
    const el = _element({ [PRESS_ATTR]: "" });
    expect(_press(el, "Enter")).toBe(true);
    expect(_press(el, " ")).toBe(true);
    expect(el.clicks).toBe(2);
  });

  test("leaves other keys, other elements and handled events alone", () => {
    const el = _element({ [PRESS_ATTR]: "" });
    const plain = _element();
    _press(el, "a");
    _press(el, "Enter", { defaultPrevented: true });
    _press(el, "Enter", { metaKey: true });
    _press(plain, "Enter");
    expect(el.clicks + plain.clicks).toBe(0);
  });
});
