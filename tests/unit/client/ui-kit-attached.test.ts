import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fitPlaceholder } from "../../../src/client/ui-kit/fit-text";
import { keepOnScreen } from "../../../src/client/ui-kit/keep-on-screen";
import { trackKeyboard } from "../../../src/client/ui-kit/keyboard";

const CHAR_WIDTH = 10;
const STUBBED = [
  "document",
  "window",
  "getComputedStyle",
  "HTMLInputElement",
  "MutationObserver",
  "ResizeObserver",
  "requestAnimationFrame",
  "Node",
];

const _globals = globalThis as unknown as Record<string, unknown>;
let _saved: Record<string, unknown> = {};
let _resized: (() => void)[] = [];
let _rootStyle: Record<string, string> = {};
let _listeners: Record<string, (event: unknown) => void> = {};

class FakeInput {
  placeholder = "Search with this picture";
  clientWidth = 1000;
  removeAttribute(): void {}
  toggleAttribute(): void {}
}

const _listen = (name: string, handler: (event: unknown) => void): void => {
  _listeners[name] = handler;
};

const _view = { height: 800, offsetTop: 0, scale: 1, addEventListener: () => {} };

beforeEach(() => {
  _saved = Object.fromEntries(STUBBED.map((name) => [name, _globals[name]]));
  _resized = [];
  _rootStyle = {};
  _listeners = {};
  Object.assign(_globals, {
    document: {
      documentElement: {
        style: { setProperty: (name: string, value: string) => (_rootStyle[name] = value) },
      },
      fonts: { addEventListener: () => {} },
      createElement: () => ({
        getContext: () => ({
          measureText: (text: string) => ({ width: text.length * CHAR_WIDTH }),
        }),
      }),
    },
    window: { innerHeight: 800, visualViewport: _view, addEventListener: _listen },
    getComputedStyle: () => ({
      paddingLeft: "0px",
      paddingRight: "0px",
      font: "",
      letterSpacing: "normal",
    }),
    HTMLInputElement: FakeInput,
    Node: class {},
    MutationObserver: class {
      observe(): void {}
    },
    ResizeObserver: class {
      constructor(run: () => void) {
        _resized.push(run);
      }
      observe(): void {}
    },
    requestAnimationFrame: (run: () => void) => run(),
  });
});

afterEach(() => {
  Object.assign(_globals, _saved);
});

describe("fitPlaceholder", () => {
  test("the full hint survives a spell where fitting is switched off", () => {
    const input = new FakeInput();
    let on = true;
    fitPlaceholder(input as unknown as HTMLElement, { shorter: ["Refine"], when: () => on });
    const resize = (width: number): void => {
      input.clientWidth = width;
      _resized[0]();
    };
    resize(80);
    expect(input.placeholder).toBe("Refine");
    on = false;
    resize(80);
    expect(input.placeholder).toBe("Search with this picture");
    on = true;
    resize(80);
    resize(1000);
    expect(input.placeholder).toBe("Search with this picture");
  });
});

describe("keepOnScreen", () => {
  test("a menu that was taken out and put back still follows the page", () => {
    let fits = 0;
    const menu = {
      isConnected: true,
      get offsetHeight(): number {
        fits += 1;
        return 0;
      },
    };
    keepOnScreen(menu as unknown as HTMLElement);
    _resized[0]();
    menu.isConnected = false;
    _listeners.scroll({ target: null });
    menu.isConnected = true;
    _resized[0]();
    const before = fits;
    _listeners.scroll({ target: null });
    expect(fits).toBe(before + 1);
  });
});

describe("trackKeyboard", () => {
  test("zooming in with two fingers is not a keyboard", () => {
    Object.assign(_view, { height: 400, scale: 2 });
    trackKeyboard();
    expect(_rootStyle).toEqual({ "--keyboard-height": "0px", "--visible-height": "800px" });
  });
});
