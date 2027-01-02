import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  SEARCH_START_EVENT,
  type SearchStart,
} from "../../../src/shared/search-start";

const page = new EventTarget();
const before = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeAll(() => {
  Object.defineProperty(globalThis, "window", {
    value: page,
    configurable: true,
  });
});

afterAll(() => {
  if (before) Object.defineProperty(globalThis, "window", before);
  else Reflect.deleteProperty(globalThis, "window");
});

test("a search goes on unless somebody on the page takes it", async () => {
  const { state } = await import("../../../src/client/state");
  const { isSearchTaken } =
    await import("../../../src/client/utils/search/search-start");
  expect(isSearchTaken("!!wiki", "web")).toBe(false);

  const seen: SearchStart[] = [];
  page.addEventListener(SEARCH_START_EVENT, (event) => {
    const { detail } = event as CustomEvent<SearchStart>;
    seen.push(detail);
    if (detail.query.startsWith("!!")) event.preventDefault();
  });
  state.isInitialLoad = true;
  expect(isSearchTaken("cats", "images")).toBe(false);
  expect(state.isInitialLoad).toBe(true);
  expect(isSearchTaken(" !!wiki ", "web")).toBe(true);
  expect(state.isInitialLoad).toBe(false);
  expect(seen).toEqual([
    { query: "cats", type: "images", replace: true },
    { query: "!!wiki", type: "web", replace: true },
  ]);
});
