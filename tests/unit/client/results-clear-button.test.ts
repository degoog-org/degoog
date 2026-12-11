import { afterEach, describe, expect, test } from "bun:test";
import {
  RESULTS_CLEAR_BUTTON_ID,
  syncResultsClearButton,
} from "../../../src/client/utils/search/results-clear-button";

const savedDocument = (globalThis as { document?: unknown }).document;

const _installButton = (): Map<string, string> => {
  const attributes = new Map<string, string>([["style", "display: none"]]);
  const button = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
  };
  Object.assign(globalThis, {
    document: {
      getElementById: (id: string) => (id === RESULTS_CLEAR_BUTTON_ID ? button : null),
    },
  });
  return attributes;
};

afterEach(() => {
  Object.assign(globalThis, { document: savedDocument });
});

describe("syncResultsClearButton", () => {
  test("shows the clear button when the search bar has a query", () => {
    const attributes = _installButton();
    syncResultsClearButton("hello");
    expect(attributes.get("style")).toBe("");
  });

  test("hides the clear button when the search bar is empty", () => {
    const attributes = _installButton();
    syncResultsClearButton("hello");
    syncResultsClearButton("");
    expect(attributes.get("style")).toBe("display:none");
  });

  test("does nothing when the results header is not rendered", () => {
    Object.assign(globalThis, { document: { getElementById: () => null } });
    expect(() => syncResultsClearButton("hello")).not.toThrow();
  });
});
