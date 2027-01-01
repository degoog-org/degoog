import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import type {
  ExtensionSource,
  PageContext,
} from "../../src/client/toolkit/context";
import type { PartContext } from "../../src/client/toolkit/run-part";
import { FakeElement, innerHtmlOf, installFakeDom } from "../helpers/fake-dom";

type Toolkit = typeof import("../../src/client/toolkit/degoog");

const SOURCE: ExtensionSource = {
  base: "",
  folder: "voice",
  namespace: "voice",
};
const elements = new Map<string, unknown>();
const body = new FakeElement("body");
const said: string[] = [];
const globals = globalThis as Record<string, unknown>;
const tell = spyOn(console, "error").mockImplementation(() => {});

class FakeHtmlElement extends FakeElement {
  dataset: Record<string, string> = {};

  constructor() {
    super("degoog-part");
  }

  get isConnected(): boolean {
    let at: FakeElement | null = this.parentNode;
    while (at && at !== body) at = at.parentNode;
    return at === body;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

const saved = {
  HTMLElement: globals.HTMLElement,
  customElements: globals.customElements,
};
let restoreDom: () => void;
let toolkit: Toolkit;
let ctx: PageContext;

const Panel = ({ word }: { word: string }, { state }: PartContext): unknown =>
  toolkit.jsx("p", { children: [word, " ", String(state.said ?? "nothing")] });

const append = (to: FakeElement): FakeElement =>
  Object.assign(to, { append: (node: FakeElement) => to.appendChild(node) });
const shownIn = (el: HTMLElement): string =>
  innerHtmlOf(el as unknown as FakeElement);
const place = (): Element =>
  append(new FakeElement("div")) as unknown as Element;

beforeAll(async () => {
  restoreDom = installFakeDom();
  Object.assign(globals.document as object, {
    body: append(body),
    documentElement: { lang: "en" },
    querySelector: () => null,
  });
  globals.HTMLElement = FakeHtmlElement;
  globals.customElements = {
    define: (tag: string, element: unknown) => elements.set(tag, element),
    get: (tag: string) => elements.get(tag),
  };
  const { browserContext } = await import("../../src/client/toolkit/context");
  ctx = browserContext(SOURCE);
  expect(() => ctx.show("text")).toThrow(
    "show() takes a component, such as show(<Panel />)",
  );
  toolkit = await import("../../src/client/toolkit/degoog");
  toolkit.keepPart({
    default: Panel as never,
    mount: (_props, { signal }) => {
      said.push("mount");
      signal.addEventListener("abort", () => said.push("signal"));
      return () => said.push("cleanup");
    },
  });
});

beforeEach(() => {
  said.length = 0;
  tell.mockClear();
});

afterAll(() => {
  restoreDom();
  Object.assign(globals, saved);
  tell.mockRestore();
});

test("shows a component at the end of the page, and redraws it when its state changes", async () => {
  const panel = ctx.show(toolkit.jsx(Panel as never, { word: "Listening" }));
  expect(body.children.at(-1)).toBe(panel.el as never);
  expect(panel.el.dataset.ext).toBe("voice");
  expect(shownIn(panel.el)).toBe("<p>Listening nothing</p>");
  panel.state.said = "The history of Rome";
  await Bun.sleep(0);
  expect(shownIn(panel.el)).toBe("<p>Listening The history of Rome</p>");
  await Bun.sleep(0);
  panel.remove();
  expect(said).toEqual(["mount", "signal", "cleanup"]);
  expect(body.children).toHaveLength(0);
});

test("takes the place it gets, and a component written in the same file", () => {
  const Toast = ({ word }: { word: string }): unknown =>
    toolkit.jsx("b", { children: word });
  const bar = place();
  const { el } = ctx.show(
    toolkit.jsx(Toast as never, { word: "Blocked" }),
    bar,
  );
  expect(el.parentNode).toBe(bar as never);
  expect(shownIn(el)).toBe("<b>Blocked</b>");
});

test("goes away with the component that showed it", async () => {
  const { browserContext } = await import("../../src/client/toolkit/context");
  const running = new AbortController();
  const bar = place();
  browserContext(SOURCE, running.signal).show(
    toolkit.jsx(Panel as never, { word: "Inside" }),
    bar,
  );
  running.abort();
  expect(bar.children).toHaveLength(0);
  expect(said).toContain("signal");
});

test("leaves nothing behind when the component breaks", () => {
  const Broken = (): never => {
    throw new Error("broken on purpose");
  };
  const bar = place();
  ctx.show(toolkit.jsx(Broken, {}), bar);
  expect(bar.children).toHaveLength(0);
  expect(tell).toHaveBeenCalledTimes(1);
});
