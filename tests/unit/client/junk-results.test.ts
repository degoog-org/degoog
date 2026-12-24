import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { ScoredResult } from "../../../src/shared/search-types";
import { state } from "../../../src/client/state";
import { installClientEnv } from "../../helpers/client-env";
import { FakeElement, installFakeDom } from "../../helpers/fake-dom";

const TEMPLATE =
  '<div class="result-item"><a class="result-title">{{ title }}</a>{{#if junk}}<i class="mark"></i>{{/if junk}}</div>';

let restoreEnv: () => void;
let restoreDom: () => void;
let dom: typeof import("../../../src/client/utils/search/streaming/streaming-search-dom");
let renderer: typeof import("../../../src/client/modules/renderer/render");
let list: FakeElement;

const result = (name: string, score: number, junk = false): ScoredResult => ({
  title: name,
  url: `https://example.com/${name}`,
  snippet: "",
  source: "Beta",
  sources: ["Beta"],
  score,
  ...(junk ? { junk: true } : {}),
});

const container = (): HTMLElement => list as unknown as HTMLElement;
const titles = (): string[] => list.querySelectorAll("a.result-title").map((a) => a.textContent);

beforeAll(async () => {
  restoreEnv = installClientEnv({ t: (key) => (key.endsWith("junk-hidden") ? "hidden {show}" : key) });
  restoreDom = installFakeDom();
  Object.assign(document, {
    documentElement: { lang: "en" },
    querySelector: () => null,
    querySelectorAll: (selector: string) =>
      selector.startsWith("template") ? [{ innerHTML: TEMPLATE }] : [],
    getElementById: (id: string) =>
      id === "results-list" ? list : id === "results-layout" ? new FakeElement("div") : null,
  });
  dom = await import("../../../src/client/utils/search/streaming/streaming-search-dom");
  renderer = await import("../../../src/client/modules/renderer/render");
});

beforeEach(() => {
  list = new FakeElement("div");
  state.currentType = "web";
  state.searchSeq += 1;
  state.hideJunkResults = true;
});

afterAll(() => {
  state.hideJunkResults = false;
  state.junkShownSeq = null;
  state.currentResults = [];
  restoreDom();
  restoreEnv();
});

describe("hiding junk results", () => {
  test("is off by default and then only marks", () => {
    state.hideJunkResults = false;
    renderer.renderResults([result("a", 2), result("b", 1, true)]);
    expect(titles()).toEqual(["a", "b"]);
    expect(list.querySelectorAll("i.mark")).toHaveLength(1);
  });

  test("a streamed result comes back in its place when it loses the mark, and goes when it gets one", () => {
    const seen = new Set<string>();
    dom.updateResults(container(), [result("a", 3), result("b", 2, true), result("c", 1)], seen);
    expect(titles()).toEqual(["a", "c"]);
    dom.updateResults(container(), [result("a", 3), result("b", 2), result("c", 1, true)], seen);
    expect(titles()).toEqual(["a", "b"]);
  });

  test("a changed mark redraws the row when nothing is hidden", () => {
    state.hideJunkResults = false;
    const seen = new Set<string>();
    dom.updateResults(container(), [result("a", 1, true)], seen);
    dom.updateResults(container(), [result("a", 1)], seen);
    expect(list.querySelectorAll("i.mark")).toHaveLength(0);
  });

  test("pages added by infinite scroll hide them too", () => {
    const rows = [result("a", 2, true), result("b", 1)];
    dom.updatePageRows(container(), rows, 2, 10);
    expect(titles()).toEqual(["b"]);
    dom.updatePageRows(container(), [result("a", 2), result("b", 1)], 2, 10);
    expect(titles()).toEqual(["a", "b"]);
  });

  test("a page with only junk says so, and shows it on request for this search only", () => {
    const junk = [result("a", 2, true), result("b", 1, true)];
    state.currentResults = junk;
    renderer.renderResults(junk);
    expect(titles()).toEqual([]);
    expect(list.textContent).toContain("junk-show");

    list.querySelector("button")?.dispatch("click");
    expect(titles()).toEqual(["a", "b"]);

    state.searchSeq += 1;
    renderer.renderResults(junk);
    expect(titles()).toEqual([]);
  });
});
