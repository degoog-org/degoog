import { describe, expect, test } from "bun:test";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import { Hono } from "hono";
import { compressEvents } from "../../../src/server/utils/net/compress-events";

const UNPACKERS = { br: createBrotliDecompress, gzip: createGunzip };

const openStream = async (encoding: string) => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      source = controller;
    },
    cancel: () => {
      cancelled = true;
    },
  });
  const app = new Hono().get("/", compressEvents, () => new Response(body));
  const res = await app.request("/", { headers: { "Accept-Encoding": encoding } });
  const send = (text: string): void => source.enqueue(new TextEncoder().encode(text));
  return { res, send, wasCancelled: () => cancelled };
};

describe("compressEvents", () => {
  test.each(["br", "gzip"] as const)("%s delivers an event before the next one is sent", async (encoding) => {
    const { res, send } = await openStream(encoding);
    const reader = res.body!.getReader();
    const unpacker = UNPACKERS[encoding]();
    const firstText = new Promise<string>((resolve) => {
      unpacker.once("data", (chunk: Buffer) => resolve(chunk.toString()));
    });

    send("event: first\n\n");
    void (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        unpacker.write(value);
      }
    })();

    expect(res.headers.get("Content-Encoding")).toBe(encoding);
    expect(await firstText).toBe("event: first\n\n");
  });

  test("a visitor who leaves still cancels the search", async () => {
    const { res, send, wasCancelled } = await openStream("br");
    send("event: first\n\n");
    await res.body!.cancel();
    await Bun.sleep(0);
    expect(wasCancelled()).toBe(true);
  });

  test("a Vary header that is already there survives", async () => {
    const app = new Hono().get("/", compressEvents, () => new Response("event: first\n\n", { headers: { Vary: "Origin" } }));
    const res = await app.request("/", { headers: { "Accept-Encoding": "br" } });
    expect(res.headers.get("Vary")).toBe("Origin, Accept-Encoding");
  });

  test("a client that accepts neither encoding gets plain text", async () => {
    const { res } = await openStream("identity");
    expect(res.headers.has("Content-Encoding")).toBe(false);
  });
});
