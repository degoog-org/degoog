import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { SearchUiConfig } from "../../../src/client/utils/search/streaming/streaming-config";
import { state } from "../../../src/client/state";
import { installClientEnv } from "../../helpers/client-env";

const QUERY = "embarrassing rash";
const realFetch = globalThis.fetch;
const savedPost = state.postMethodEnabled;

const config = (over: Partial<SearchUiConfig> = {}): SearchUiConfig => ({
  enabled: true,
  disabledTypes: [],
  infiniteScroll: false,
  panelsMaxWaitMs: 0,
  ...over,
});

let restoreEnv: () => void;
let streamRequest: typeof import("../../../src/client/utils/search/streaming/stream-request");

beforeAll(async () => {
  restoreEnv = installClientEnv();
  streamRequest = await import("../../../src/client/utils/search/streaming/stream-request");
});

afterEach(() => {
  globalThis.fetch = realFetch;
  state.postMethodEnabled = savedPost;
});

afterAll(() => restoreEnv());

describe("streaming with POST search", () => {
  test("shows results as they arrive with either method", () => {
    for (const post of [false, true]) {
      state.postMethodEnabled = post;
      expect(streamRequest.streamsProgressively(config(), "web")).toBe(true);
    }
  });

  test("still waits when streaming is off, or off for that type", () => {
    state.postMethodEnabled = true;
    expect(streamRequest.streamsProgressively(config({ enabled: false }), "web")).toBe(false);
    expect(streamRequest.streamsProgressively(config({ disabledTypes: ["news"] }), "news")).toBe(false);
  });

  test("delivers each event as it lands and keeps the search out of the URL", async () => {
    state.postMethodEnabled = true;
    const requests: { url: string; init?: RequestInit }[] = [];
    let feed: ReadableStreamDefaultController<Uint8Array> | undefined;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      return new Response(new ReadableStream<Uint8Array>({ start: (c) => void (feed = c) }));
    }) as unknown as typeof fetch;

    const seen: string[] = [];
    const source = streamRequest.openSearchStream(QUERY, {}, "web", 1);
    source.addEventListener("engine-result", (e) => seen.push(e.data));
    await Bun.sleep(5);

    feed?.enqueue(new TextEncoder().encode("event: engine-result\ndata: 1\n\n"));
    await Bun.sleep(5);
    expect(seen).toEqual(["1"]);
    feed?.enqueue(new TextEncoder().encode("event: engine-result\ndata: 2\n\n"));
    await Bun.sleep(5);
    expect(seen).toEqual(["1", "2"]);
    source.close();

    expect(requests).toHaveLength(1);
    expect(requests[0].init?.method).toBe("POST");
    expect(new URL(requests[0].url, "http://localhost").search).toBe("");
    expect(JSON.parse(String(requests[0].init?.body))).toMatchObject({ query: QUERY });
  });
});
