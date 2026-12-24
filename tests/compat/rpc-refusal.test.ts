import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBridge } from "../../src/server/extensions/compatibility-layer/rpc";
import { THREAT_LEVEL, isSentinelBreach, sentinel } from "../../src/server/utils/security/sentinel";

const RUNNER = `
const say = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
let step = 0;
for await (const line of console) {
  if (step++ === 0) say({ rpc: "fetch", id: 1, url: "https://example.test/", method: "GET" });
  else {
    say({ ok: false, error: "page 1 in /srv/runner: " + JSON.parse(line).error });
    break;
  }
}
`;

let dir = "";
let runner = "";

const failWith = async (onFetch: () => never): Promise<unknown> => {
  try {
    await runBridge({ bin: process.execPath, args: [], label: "test" }, runner, {}, {
      onFetch: async () => onFetch(),
    });
  } catch (err) {
    return err;
  }
  throw new Error("expected the runner to fail");
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-rpc-"));
  runner = join(dir, "runner.mjs");
  await Bun.write(runner, RUNNER);
});

afterAll(() => rm(dir, { recursive: true, force: true }));

describe("a bridged engine that fails", () => {
  test("keeps the refusal of the site it asked, without the runner's own text", async () => {
    const err = await failWith(() => sentinel({ ok: false, status: 429 }, "Bridged") as never);
    expect(isSentinelBreach(err)).toBe(true);
    expect(err).toMatchObject({
      status: THREAT_LEVEL.NETWORK,
      message: "Bridged upstream returned HTTP 429",
    });
  });

  test("stays a timeout when the page it asked for never came", async () => {
    const err = await failWith(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(err).toMatchObject({
      name: "TimeoutError",
      message: "page 1 in /srv/runner: The operation timed out.",
    });
  });

  test("is no timeout just because the page's address says so", async () => {
    const err = await failWith(() => {
      throw new Error("Too many redirects: http://127.0.0.1/?q=timeout");
    });
    expect(err).toMatchObject({ name: "Error" });
  });

  test("does not turn any other failure into a reason for people", async () => {
    const err = await failWith(() => {
      throw new Error("connect 127.0.0.1:9");
    });
    expect(isSentinelBreach(err)).toBe(false);
  });
});
