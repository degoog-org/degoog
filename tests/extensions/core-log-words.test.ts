import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import type { PluginContext } from "../../src/server/types/extension";
import { getSuggestionsFromProviders } from "../../src/server/extensions/autocomplete/registry";
import {
  autocompleteCache,
  createCache,
  useCache,
} from "../../src/server/utils/cache/cache";
import { logger } from "../../src/server/utils/logger";

const OUTGOING_MOD = "../../src/server/utils/net/outgoing";
const outgoingReal = { ...(await import(OUTGOING_MOD)) };
const NOBODY = "http://127.0.0.1:9/";
const WORDS = "zzyzxville";
const debug = spyOn(logger, "debug");

const logged = (): string => Bun.inspect(debug.mock.calls, { depth: 10 });

beforeAll(() => {
  mock.module(OUTGOING_MOD, () => ({
    ...outgoingReal,
    outgoingFetch: (url: string) => fetch(`${NOBODY}?from=${url}`),
  }));
});

afterEach(() => debug.mockClear());

afterAll(() => {
  debug.mockRestore();
  mock.module(OUTGOING_MOD, () => outgoingReal);
});

describe("what somebody searched for stays out of the log", () => {
  test("the Wikipedia panel can't reach Wikipedia", async () => {
    const { slot } =
      await import("../../src/server/extensions/commands/builtins/wikipedia");
    slot.init?.({
      template: "",
      useCache,
      createCache,
    } as unknown as PluginContext);
    await slot.trigger(WORDS);
    expect(logged()).toContain("ECONNREFUSED");
    expect(logged()).not.toContain(WORDS);
  });

  test("suggestions come from the cache", async () => {
    await autocompleteCache.set(`ac:${WORDS}`, [
      { text: "anything", source: "somebody" },
    ]);
    await getSuggestionsFromProviders(WORDS);
    expect(logged()).toContain("cache hit");
    expect(logged()).not.toContain(WORDS);
  });
});
