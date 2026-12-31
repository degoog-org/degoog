import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  brotliDecompressSync,
  createBrotliDecompress,
  createGunzip,
  createZstdDecompress,
  gunzipSync,
  zstdDecompressSync,
} from "node:zlib";
import { Hono } from "hono";
import { compressEvents, compressJson } from "../../../src/server/utils/net/compress-results";
import { clearServerSettingsCache, updateInstanceSettings } from "../../../src/server/utils/settings/server-settings";

const UNPACKERS = { br: createBrotliDecompress, zstd: createZstdDecompress, gzip: createGunzip };
const BROWSER = "gzip, deflate, br, zstd";
const FIRST = "event: first\ndata: {}\n\n";

const dir = mkdtempSync(join(tmpdir(), "degoog-compress-results-"));
const savedFile = process.env.DEGOOG_SERVER_SETTINGS_FILE;
process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
clearServerSettingsCache();

beforeEach(() => updateInstanceSettings({ resultCompression: "brotli" }));

afterAll(() => {
  if (savedFile === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
  else process.env.DEGOOG_SERVER_SETTINGS_FILE = savedFile;
  clearServerSettingsCache();
  rmSync(dir, { recursive: true, force: true });
});

const openStream = async (encoding: string, headers: Record<string, string> = {}) => {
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
  const res = await app.request("/", { headers: { "Accept-Encoding": encoding, ...headers } });
  const send = (text: string): void => source.enqueue(new TextEncoder().encode(text));
  return { res, send, wasCancelled: () => cancelled };
};

const encodingFor = async (accepted: string, headers?: Record<string, string>): Promise<string | null> => {
  const { res } = await openStream(accepted, headers);
  await res.body!.cancel();
  return res.headers.get("Content-Encoding");
};

describe("compressEvents", () => {
  test.each([
    ["brotli", "br"],
    ["zstd", "zstd"],
    ["gzip", "gzip"],
  ] as const)("%s delivers an event before the next one is sent", async (setting, encoding) => {
    await updateInstanceSettings({ resultCompression: setting });
    const { res, send } = await openStream(BROWSER);
    const reader = res.body!.getReader();
    const unpacker = UNPACKERS[encoding]();
    const firstText = new Promise<string>((resolve) => {
      unpacker.once("data", (chunk: Buffer) => resolve(chunk.toString()));
    });

    send(FIRST);
    void (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        unpacker.write(value);
      }
    })();

    expect(res.headers.get("Content-Encoding")).toBe(encoding);
    expect(await firstText).toStartWith(FIRST);
  });

  test.each([
    ["zstd", "gzip, br", "br"],
    ["zstd", "gzip", "gzip"],
    ["brotli", "gzip", "gzip"],
    ["gzip", BROWSER, "gzip"],
    ["off", BROWSER, null],
  ])("%s with a browser that accepts %s sends %s", async (setting, accepted, expected) => {
    await updateInstanceSettings({ resultCompression: setting });
    expect(await encodingFor(accepted)).toBe(expected);
  });

  test.each([
    ["cross-site", null],
    ["same-site", null],
    ["same-origin", "br"],
    ["none", "br"],
  ])("a %s request gets %s", async (site, expected) => {
    expect(await encodingFor(BROWSER, { "Sec-Fetch-Site": site })).toBe(expected);
  });

  test("the same event does not always weigh the same", async () => {
    const weigh = async (): Promise<number> => {
      const { res, send } = await openStream("br");
      send(FIRST);
      const { value } = await res.body!.getReader().read();
      return value!.length;
    };
    const weights = await Promise.all(Array.from({ length: 30 }, weigh));
    expect(new Set(weights).size).toBeGreaterThan(5);
  });

  test("a big list sent again costs next to nothing", async () => {
    const results = Array.from({ length: 2_000 }, (_, n) => ({
      title: `Result ${n}`,
      url: `https://site${n}.test/${randomBytes(12).toString("hex")}`,
      snippet: randomBytes(90).toString("base64"),
      seal: randomBytes(32).toString("hex"),
    }));
    const list = new TextEncoder().encode(`event: engine-result\ndata: ${JSON.stringify({ results })}\n\n`);
    const weigh = async (times: number): Promise<number> => {
      const body = new ReadableStream<Uint8Array>({
        start: (controller) => {
          for (let sent = 0; sent < times; sent++) controller.enqueue(list);
          controller.close();
        },
      });
      const app = new Hono().get("/", compressEvents, () => new Response(body));
      const res = await app.request("/", { headers: { "Accept-Encoding": "br" } });
      return (await res.arrayBuffer()).byteLength;
    };
    expect(await weigh(2)).toBeLessThan((await weigh(1)) * 1.2);
  });

  test("a visitor who leaves still cancels the search", async () => {
    const { res, send, wasCancelled } = await openStream("br");
    send(FIRST);
    await res.body!.cancel();
    await Bun.sleep(0);
    expect(wasCancelled()).toBe(true);
  });

  test("a Vary header that is already there survives", async () => {
    const app = new Hono().get("/", compressEvents, () => new Response(FIRST, { headers: { Vary: "Origin" } }));
    const res = await app.request("/", { headers: { "Accept-Encoding": "br" } });
    expect(res.headers.get("Vary")).toBe("Origin, Accept-Encoding");
  });

  test("a client that accepts neither encoding gets plain text", async () => {
    expect(await encodingFor("identity")).toBeNull();
  });
});

describe("compressJson", () => {
  const RESULTS = { results: [{ title: "First", url: "https://first.test/" }] };
  const ask = (headers: Record<string, string>): Promise<Response> =>
    Promise.resolve(
      new Hono().get("/", compressJson, (c) => c.json(RESULTS)).request("/", { headers: { "Accept-Encoding": BROWSER, ...headers } }),
    );

  test.each([
    ["brotli", brotliDecompressSync],
    ["zstd", zstdDecompressSync],
    ["gzip", gunzipSync],
  ] as const)("%s still parses to the same results", async (setting, unpack) => {
    await updateInstanceSettings({ resultCompression: setting });
    const packed = await (await ask({})).arrayBuffer();
    expect(JSON.parse(unpack(packed).toString())).toEqual(RESULTS);
  });

  test("the same results do not always weigh the same", async () => {
    const weigh = async (): Promise<number> => (await (await ask({})).arrayBuffer()).byteLength;
    const weights = await Promise.all(Array.from({ length: 30 }, weigh));
    expect(new Set(weights).size).toBeGreaterThan(5);
  });

  test("another site gets plain JSON", async () => {
    const res = await ask({ "Sec-Fetch-Site": "cross-site" });
    expect(res.headers.has("Content-Encoding")).toBe(false);
    expect(await res.json()).toEqual(RESULTS);
  });
});
