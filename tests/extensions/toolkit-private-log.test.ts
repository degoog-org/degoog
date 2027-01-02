import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "path";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const SCRIPT = join(import.meta.dir, "../helpers/private-log.ts");
const CITY = "Zzyzxville";
const WORDS = `${CITY} 48.1372`;
const ASKED = [CITY, CITY.toLowerCase(), "48.1372"];
const CUT_ANSWER = "HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\n{";
const SLOW_MS = 400;
const TIMEOUT_MS = 50;
const TEST_TIMEOUT_MS = 60_000;

const site = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: async (request) => {
    const url = new URL(request.url);
    const asked = url.searchParams.get("q");
    if (url.pathname === "/slow") await Bun.sleep(SLOW_MS);
    if (url.pathname === "/loop") return Response.redirect(request.url);
    if (url.pathname === "/away")
      return Response.redirect(`http://elsewhere.invalid/?q=${asked}`);
    return new Response(`{"city": ${asked}}`);
  },
});
const cut = Bun.listen({
  hostname: "127.0.0.1",
  port: 0,
  socket: {
    data: (socket) => {
      socket.end(CUT_ANSWER);
    },
  },
});
const WAYS: Record<string, string> = {
  refused: "http://127.0.0.1:9/",
  slow: new URL("/slow", site.url).href,
  nonsense: new URL("/nonsense", site.url).href,
  loop: new URL("/loop", site.url).href,
  away: new URL("/away", site.url).href,
  cut: `http://127.0.0.1:${cut.port}/`,
  forbidden: "http://elsewhere.invalid/",
  unreadable: "nope:/",
};

const plugin = (name: string, run: string): string => `
import { extension } from "degoog";
const WAYS = ${JSON.stringify(WAYS)};
const ask = async (way, words, fetch) => {
  const signal = AbortSignal.timeout(${TIMEOUT_MS});
  return (await fetch(WAYS[way] + "?q=" + encodeURIComponent(words), { signal })).json();
};
const run = ${run};
const inOne = (text, ctx) => run(...text.split(/ (.*)/).slice(0, 2), ctx);
export default extension({
  name: "${name}",
  command: { trigger: "${name}", execute: async (args, ctx) => <p>{{ [args]: await inOne(args, ctx) }}</p> },
  slot: {
    position: "above-results",
    trigger: (q) => q.startsWith("${name} "),
    execute: (q, ctx) => inOne(q.slice("${name} ".length), ctx),
  },
  routes: [{ method: "get", path: "/go", handler: (_req, ctx) => run(ctx.query.way, ctx.query.q, ctx) }],
});
`;

const PLUGINS = {
  "logs/index.jsx": plugin(
    "logs",
    `async (way, words, ctx) => { try { return await ask(way, words, ctx.fetch); } catch (err) { console.warn("no answer", err); return "<b>none</b>"; } }`,
  ),
  "throws/index.jsx": plugin(
    "throws",
    "(way, words, ctx) => ask(way, words, ctx.fetch)",
  ),
  "global/index.jsx": plugin(
    "global",
    `async (way, words) => { try { return await ask(way, words, fetch); } catch (err) { throw new Error("no answer from " + WAYS[way] + "?q=" + words, { cause: err }); } }`,
  ),
};

const logOf = async (
  folders: PluginFolders,
  env: Record<string, string>,
): Promise<string> => {
  const run = Bun.spawn(["bun", SCRIPT, WORDS, ...Object.keys(WAYS)], {
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      LOG_LEVEL: "debug",
      NO_COLOR: "1",
      DEGOOG_DATA_DIR: join(folders.dir, ".."),
      DEGOOG_PLUGINS_DIR: folders.dir,
      ...env,
    },
  });
  const printed = await Promise.all(
    [run.stdout, run.stderr].map((out) => new Response(out).text()),
  );
  expect(await run.exited).toBe(0);
  return printed.join("\n");
};

let folders: PluginFolders;

beforeAll(async () => {
  folders = await openPluginFolders();
  await folders.write(PLUGINS);
});

afterAll(async () => {
  cut.stop(true);
  await Promise.all([site.stop(true), folders.close()]);
});

describe("what a visitor typed never reaches the log", () => {
  test.each([
    ["any host allowed", {}],
    [
      "with a list of allowed hosts",
      { DEGOOG_OUTGOING_ALLOWED_HOSTS: "127.0.0.1,nope" },
    ],
  ])(
    "%s, and the request fails in every way we know",
    async (_name, env) => {
      const log = await logOf(folders, env);
      expect(log).toContain(
        "no answer TypeError: The request failed (ECONNREFUSED)",
      );
      expect(log).toContain("TimeoutError");
      for (const words of ASKED) expect(log).not.toContain(words);
    },
    TEST_TIMEOUT_MS,
  );
});
