import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FakeElement, FakeNode } from "../../helpers/fake-dom";
import { Button } from "../../../src/shared/ui/components/primitives/button";
import {
  mountModalShell,
  type MountedModal,
} from "../../../src/shared/ui/components/overlay/shell";

class PageElement extends FakeElement {
  style: Record<string, string> = {};

  contains(target: FakeNode | null): boolean {
    for (let node = target; node; node = node.parentNode)
      if (node === (this as FakeNode)) return true;
    return false;
  }
}

const _inside = (el: FakeElement): PageElement[] =>
  el.children.flatMap((child) => [child as PageElement, ..._inside(child)]);

const _ready = (el: FakeElement): void => {
  Object.assign(el, {
    style: {},
    contains: PageElement.prototype.contains,
    hasAttribute: (name: string) => el.getAttribute(name) !== null,
    getClientRects: () => ({ length: 1 }),
    querySelectorAll: () =>
      _inside(el).filter(({ tagName }) => tagName === "button"),
    focus: () => {
      page.activeElement = el;
    },
  });
};

const listeners = new Set<(e: KeyboardEvent) => void>();
const body = new PageElement("body");
const behind = new PageElement("button");
const page = {
  activeElement: behind as FakeElement,
  body,
  createElement: (tag: string) => new PageElement(tag),
  getElementById: (id: string) =>
    _inside(body).find((el) => el.getAttribute("id") === id) ?? null,
  addEventListener: (_type: string, fn: (e: KeyboardEvent) => void) =>
    listeners.add(fn),
};
const realDocument = globalThis.document;

const _press = (shiftKey = false): boolean => {
  const event = {
    key: "Tab",
    shiftKey,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  for (const listener of listeners) listener(event as unknown as KeyboardEvent);
  return event.defaultPrevented;
};

const _focused = (): string | null => page.activeElement.getAttribute("id");

const _mount = (id: string): MountedModal => {
  const appendChild = body.appendChild.bind(body);
  body.appendChild = (node) => {
    const added = appendChild(node);
    const root = node as FakeElement;
    [root, ..._inside(root)].forEach(_ready);
    return added;
  };
  const shell = mountModalShell({
    id,
    footer: Button({ id: `${id}-ok`, children: "OK" }),
  });
  body.appendChild = appendChild;
  return shell;
};

beforeAll(() => {
  Object.assign(globalThis, { document: page });
  body.appendChild(behind);
  _ready(behind);
});

afterAll(() => {
  Object.assign(globalThis, { document: realDocument });
});

describe("Tab in a dialog", () => {
  test("goes round inside it and never reaches the page behind", () => {
    const shell = _mount("first");
    expect(_press()).toBe(false);

    shell.open();
    expect(_press()).toBe(true);
    expect(_focused()).toBe("first-close");
    expect(_press(true)).toBe(true);
    expect(_focused()).toBe("first-ok");
    expect(_press()).toBe(true);
    expect(_focused()).toBe("first-close");

    shell.hide();
    behind.setAttribute("id", "behind");
    page.activeElement = behind;
    expect(_press()).toBe(false);
    expect(_focused()).toBe("behind");
  });

  test("stays in the one that opened last", () => {
    const below = _mount("below");
    const above = _mount("above");
    above.open();
    above.hide();
    below.open();
    above.open();
    _press();
    expect(_focused()).toBe("above-close");

    above.hide();
    _press();
    expect(_focused()).toBe("below-close");
    below.hide();
  });
});
