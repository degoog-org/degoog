import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { installClientEnv } from "../../helpers/client-env";

const LANGUAGES: [string, string][] = [
  ["en", "İngilizce en"],
  ["ga", "İrlandaca ga"],
  ["hr", "Hırvatça hr"],
  ["id", "Endonezce id"],
];

const _stub = (own: object = {}): object => ({
  style: {},
  dataset: {},
  classList: { toggle: () => false },
  setAttribute: () => {},
  addEventListener: () => {},
  querySelectorAll: () => [],
  ...own,
});

const options = LANGUAGES.map(([lang, textContent]) => ({
  ..._stub(),
  style: { display: "" },
  dataset: { lang },
  textContent,
}));

const filterInput = { value: "", type: (_value: string): void => {} };

const globals = globalThis as unknown as Record<string, unknown>;
const saved = { document: globals.document, fetch: globals.fetch };
let restoreEnv = (): void => {};

beforeAll(async () => {
  restoreEnv = installClientEnv();
  const elements: Record<string, object | null> = {
    "results-tabs": null,
    "tools-lang-list": _stub({ querySelectorAll: () => options }),
    "tools-lang-filter": Object.assign(filterInput, {
      addEventListener: (_: string, onInput: () => void) => {
        filterInput.type = (value) => {
          filterInput.value = value;
          onInput();
        };
      },
    }),
  };
  globals.document = {
    documentElement: { lang: "tr" },
    addEventListener: () => {},
    getElementById: (id: string) => (id in elements ? elements[id] : _stub()),
  };
  globals.fetch = () => new Promise(() => {});
  const { initOptionsDropdown } = await import(
    "../../../src/client/utils/options-dropdown/time-filter"
  );
  initOptionsDropdown();
});

afterAll(() => {
  Object.assign(globals, saved);
  restoreEnv();
});

describe("language filter on the results page", () => {
  test.each([
    ["ing", ["en"]],
    ["İNG", ["en"]],
    ["HIRVAT", ["hr"]],
    ["id", ["id"]],
    ["", ["en", "ga", "hr", "id"]],
  ])("typing %p leaves %p", (typed, expected) => {
    filterInput.type(typed);
    expect(options.filter((o) => o.style.display !== "none").map((o) => o.dataset.lang)).toEqual(expected);
  });
});
