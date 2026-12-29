import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CurlImpersonateTransport } from "../../src/server/extensions/transports/builtins/curl-impersonate";
import type { TransportContext } from "../../src/server/types/extension";

const LIB_ENV = "DEGOOG_CURL_IMPERSONATE_LIB";
const savedLib = process.env[LIB_ENV];
const dir = mkdtempSync(join(tmpdir(), "degoog-curl-swap-"));
const onlyDir = { env: { PATH: dir } };
const realSpawn = Bun.spawn;
const realSpawnSync = Bun.spawnSync;
const spies: { mockRestore: () => void }[] = [];

const install = (name: string): void =>
  writeFileSync(join(dir, name), `#!/bin/sh\necho "${name}"\n`, { mode: 0o755 });

const context = {
  useCache: () => ({ get: async () => null, set: async () => {} }),
} as unknown as TransportContext;

beforeAll(() => {
  process.env[LIB_ENV] = join(dir, "missing.so");
  spies.push(
    spyOn(Bun, "spawn").mockImplementation(((cmd: string[], options: object) =>
      realSpawn(cmd, { ...options, ...onlyDir })) as typeof Bun.spawn),
    spyOn(Bun, "spawnSync").mockImplementation(((cmd: string[]) =>
      realSpawnSync(cmd, onlyDir)) as typeof Bun.spawnSync),
  );
});

afterAll(() => {
  spies.forEach((spy) => spy.mockRestore());
  if (savedLib === undefined) delete process.env[LIB_ENV];
  else process.env[LIB_ENV] = savedLib;
  rmSync(dir, { recursive: true, force: true });
});

test("a removed binary is replaced by another installed one without a restart", async () => {
  const transport = new CurlImpersonateTransport();
  const url = "http://127.0.0.1/";
  install("curl_firefox135");
  expect(await (await transport.fetch(url, {}, context)).text()).toContain("curl_firefox135");

  rmSync(join(dir, "curl_firefox135"));
  install("curl_ff");
  await expect(transport.fetch(url, {}, context)).rejects.toThrow();
  expect(await (await transport.fetch(url, {}, context)).text()).toContain("curl_ff");
});

test.each([
  ["lost the binary behind it", `"${join(dir, "gone")}" "$@"`],
  ["only ever fails", "exit 1"],
])("a wrapper script that %s is replaced too", async (_, broken) => {
  const transport = new CurlImpersonateTransport();
  const url = "http://127.0.0.1/";
  rmSync(join(dir, "curl_ff"), { force: true });
  await transport.fetch(url, {}, context).catch(() => null);
  install("curl_firefox133");
  expect(await (await transport.fetch(url, {}, context)).text()).toContain("curl_firefox133");

  writeFileSync(join(dir, "curl_firefox133"), `#!/bin/sh\n${broken}\n`, { mode: 0o755 });
  install("curl_ff");
  await expect(transport.fetch(url, {}, context)).rejects.toThrow();
  expect(await (await transport.fetch(url, {}, context)).text()).toContain("curl_ff");
});
