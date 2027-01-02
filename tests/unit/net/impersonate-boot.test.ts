import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { impersonateAvailable } from "../../../src/server/utils/net/impersonate";

const LIB_ENV = "DEGOOG_CURL_IMPERSONATE_LIB";
const savedLib = process.env[LIB_ENV];
const savedWorker = globalThis.Worker;
const dir = mkdtempSync(join(tmpdir(), "degoog-impersonate-"));
const libPath = join(dir, "libcurl-impersonate.so");

class BrokenWorker {
  constructor() {
    throw new Error("no threads left");
  }
}

class ReadyWorker {
  static last: ReadyWorker;
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: unknown) => void;
  constructor() {
    ReadyWorker.last = this;
  }
  unref(): void {}
  postMessage(): void {
    queueMicrotask(() => this.onmessage?.({ data: { type: "ready" } }));
  }
}

const useWorker = (stub: unknown): void => {
  globalThis.Worker = stub as typeof Worker;
};

beforeAll(() => {
  process.env[LIB_ENV] = libPath;
});

afterAll(() => {
  ReadyWorker.last?.onerror?.("test over");
  globalThis.Worker = savedWorker;
  if (savedLib === undefined) delete process.env[LIB_ENV];
  else process.env[LIB_ENV] = savedLib;
  rmSync(dir, { recursive: true, force: true });
});

test("a missing library or a worker that can't start is retried instead of sticking", async () => {
  useWorker(BrokenWorker);
  expect(await impersonateAvailable()).toBe(false);

  writeFileSync(libPath, "");
  expect(await impersonateAvailable()).toBe(false);

  useWorker(ReadyWorker);
  expect(await impersonateAvailable()).toBe(true);
});
