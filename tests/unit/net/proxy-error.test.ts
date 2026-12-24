import { describe, expect, test } from "bun:test";
import net from "node:net";
import { fetchViaSocks } from "../../../src/server/utils/net/socks-fetch";
import { fetchViaHttpProxy } from "../../../src/server/utils/net/http-proxy-fetch";
import { isProxyConnectError } from "../../../src/server/utils/net/proxy-error";
import { curlFailure } from "../../../src/server/utils/net/curl-failure";

const TIMEOUT_NAME = "TimeoutError";
const DEAD_PROXY_PORT = 1;

const failure = async (run: () => Promise<Response>): Promise<unknown> => {
  try {
    await run();
  } catch (err) {
    return err;
  }
  throw new Error("expected the request to fail");
};

describe("proxy connect errors", () => {
  test("a dead socks proxy is reported as the proxy's fault", async () => {
    const err = await failure(() =>
      fetchViaSocks("https://example.test/", `socks5://127.0.0.1:${DEAD_PROXY_PORT}`),
    );
    expect(isProxyConnectError(err)).toBe(true);
  });

  test("a dead http proxy is reported as the proxy's fault", async () => {
    const err = await failure(() =>
      fetchViaHttpProxy("https://example.test/", `http://127.0.0.1:${DEAD_PROXY_PORT}`),
    );
    expect(isProxyConnectError(err)).toBe(true);
  });

  test("a proxy that never answers is the proxy's fault and a timeout", async () => {
    const silent = net.createServer();
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const { port } = silent.address() as net.AddressInfo;
    const err = await failure(() =>
      fetchViaHttpProxy("https://example.test/", `http://127.0.0.1:${port}`, {}, 20),
    );
    silent.close();
    expect(isProxyConnectError(err)).toBe(true);
    expect((err as Error).cause).toMatchObject({ name: TIMEOUT_NAME });
  });

  test("curl running out of time is a timeout by name, whatever curl calls it", () => {
    for (const proxied of [true, false]) {
      expect(curlFailure(28, "Operation too slow", proxied).name).toBe(TIMEOUT_NAME);
      expect(curlFailure(47, "Too many redirects: /timeout", proxied).name).not.toBe(TIMEOUT_NAME);
    }
  });

  test("curl only blames the proxy for proxy exit codes while a proxy is in use", () => {
    expect(isProxyConnectError(curlFailure(7, "failed to connect", true))).toBe(true);
    expect(isProxyConnectError(curlFailure(97, "proxy handshake", true))).toBe(true);
    expect(isProxyConnectError(curlFailure(7, "failed to connect", false))).toBe(false);
    expect(isProxyConnectError(curlFailure(28, "timed out", true))).toBe(false);
  });
});
