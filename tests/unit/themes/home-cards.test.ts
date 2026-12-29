import { describe, expect, test } from "bun:test";
import { anyHomeCards } from "../../../src/server/utils/extension-support/home-cards";

describe("anyHomeCards", () => {
  test("is false when no plugin mentions home cards", async () => {
    expect(await anyHomeCards([{ id: "a-command" }, { id: "b-slot", homeCards: false }])).toBe(false);
  });

  test("believes a plain flag and asks a function", async () => {
    expect(await anyHomeCards([{ id: "a-command", homeCards: true }])).toBe(true);
    expect(await anyHomeCards([{ id: "a-command", homeCards: () => false }])).toBe(false);
    expect(await anyHomeCards([{ id: "a-command", homeCards: async () => true }])).toBe(true);
  });

  test("a plugin that throws does not take the page or the next plugin down", async () => {
    const broken = () => {
      throw new Error("nope");
    };
    expect(await anyHomeCards([{ id: "a-command", homeCards: broken }])).toBe(false);
    expect(
      await anyHomeCards([
        { id: "a-command", homeCards: broken },
        { id: "b-command", homeCards: true },
      ]),
    ).toBe(true);
  });

  test("a plugin that never answers does not hold the page back", async () => {
    const silent = () => new Promise<boolean>(() => {});
    expect(await anyHomeCards([{ id: "a-command", homeCards: silent }])).toBe(false);
  });
});
