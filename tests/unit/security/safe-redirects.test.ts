import { beforeEach, describe, expect, mock, test } from "bun:test";
import * as dns from "dns/promises";
import type { TransportFetchOptions } from "../../../src/server/types/extension";

const asked: string[] = [];

mock.module("dns/promises", () => ({
  ...dns,
  lookup: async (host: string) => {
    asked.push(host);
    return [{ address: "192.168.1.9", family: 4 }];
  },
}));

const { fetchWithSafeRedirects } = await import("../../../src/server/utils/security/safe-redirects");

const redirectTo = (location: string): Response =>
  new Response(null, { status: 302, headers: { location } });

const recorder = (responses: Record<string, Response>) => {
  const calls: { url: string; init: TransportFetchOptions }[] = [];
  const fetchFn = async (url: string, init: TransportFetchOptions): Promise<Response> => {
    calls.push({ url, init });
    return responses[url] ?? new Response("ok", { status: 200 });
  };
  return { calls, fetchFn };
};

describe("fetchWithSafeRedirects", () => {
  test("refuses a redirect that lands on a private address", async () => {
    const { calls, fetchFn } = recorder({
      "http://93.184.215.14/start": redirectTo("http://127.0.0.1:8080/admin"),
    });
    const res = await fetchWithSafeRedirects(fetchFn, "http://93.184.215.14/start", {});
    expect(res).toBeNull();
    expect(calls.map((c) => c.url)).toEqual(["http://93.184.215.14/start"]);
  });

  test("refuses a private starting address without fetching it", async () => {
    const { calls, fetchFn } = recorder({});
    expect(await fetchWithSafeRedirects(fetchFn, "http://10.0.0.1/", {})).toBeNull();
    expect(calls).toEqual([]);
  });

  test("follows public redirects hop by hop with redirects handled manually", async () => {
    const { calls, fetchFn } = recorder({
      "http://93.184.215.14/a": redirectTo("/b"),
    });
    const res = await fetchWithSafeRedirects(fetchFn, "http://93.184.215.14/a", {
      headers: { Accept: "text/html" },
    });
    expect(res?.status).toBe(200);
    expect(calls.map((c) => c.url)).toEqual(["http://93.184.215.14/a", "http://93.184.215.14/b"]);
    expect(calls.every((c) => c.init.redirect === "manual")).toBe(true);
    expect(calls[1].init.headers).toEqual({ Accept: "text/html" });
  });

  describe("behind a proxy", () => {
    const viaProxy = true;

    beforeEach(() => {
      asked.length = 0;
    });

    test("names are left for the proxy to look up", async () => {
      const { calls, fetchFn } = recorder({
        "http://pictures.example/a": redirectTo("http://cdn.example/b"),
      });
      const res = await fetchWithSafeRedirects(fetchFn, "http://pictures.example/a", {}, { viaProxy });
      expect(res?.status).toBe(200);
      expect(calls).toHaveLength(2);
      expect(asked).toEqual([]);
    });

    test.each(["http://127.0.0.1/", "http://[::1]/", "http://192.168.1.1/", "http://localhost/", "http://router/", "http://nas.local/", "http://nas.lan./", "http://localhost.localdomain/", "http://nas.private/"])(
      "%s is still refused",
      async (url) => {
        const { calls, fetchFn } = recorder({});
        expect(await fetchWithSafeRedirects(fetchFn, url, {}, { viaProxy })).toBeNull();
        expect(calls).toEqual([]);
        expect(asked).toEqual([]);
      },
    );

    test.each(["http://2130706433/", "http://0x7f000001/", "http://127.1/", "http://127.0.0.1./", "http://[::ffff:127.0.0.1]/", "http://localhost.localdomain/"])(
      "a redirect to %s is still refused",
      async (url) => {
        const { calls, fetchFn } = recorder({ "http://pictures.example/a": redirectTo(url) });
        expect(await fetchWithSafeRedirects(fetchFn, "http://pictures.example/a", {}, { viaProxy })).toBeNull();
        expect(calls).toHaveLength(1);
        expect(asked).toEqual([]);
      },
    );

    test("local images still work when they are allowed", async () => {
      const { calls, fetchFn } = recorder({});
      const access = { enabled: true, patterns: ["^192\\.168\\."] };
      expect(await fetchWithSafeRedirects(fetchFn, "http://nas.lan/a.png", {}, { access, viaProxy })).not.toBeNull();
      expect(calls).toHaveLength(1);
    });

    test("without a proxy names are still checked here", async () => {
      const { fetchFn } = recorder({});
      expect(await fetchWithSafeRedirects(fetchFn, "http://pictures.example/a", {})).toBeNull();
      expect(asked).toEqual(["pictures.example"]);
    });
  });
});
