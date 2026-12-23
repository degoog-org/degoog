import { describe, test, expect, beforeAll, afterAll } from "bun:test";

let proxyRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

beforeAll(async () => {
  const { initServerKey } = await import("../../src/server/utils/security/server-key");
  await initServerKey();
  const mod = await import("../../src/server/routes/proxy");
  proxyRouter = mod.default;
});

describe("routes/proxy", () => {
  test("GET /api/proxy/image without url returns 400", async () => {
    const res = await proxyRouter.request("http://localhost/api/proxy/image");
    expect(res.status).toBe(400);
  });

  test("GET /api/proxy/image with invalid url returns 400", async () => {
    const res = await proxyRouter.request(
      "http://localhost/api/proxy/image?url=not-a-valid-url",
    );
    expect(res.status).toBe(400);
  });

  test("signed URL to a private IP is blocked", async () => {
    const { buildSignedProxyUrl } = await import(
      "../../src/server/utils/net/proxy-sign"
    );
    const signed = buildSignedProxyUrl("http://127.0.0.1:8080/x.png");
    const res = await proxyRouter.request(`http://localhost${signed}`);
    expect(res.status).toBe(502);
  });
});

describe("routes/proxy jxl", () => {
  const JXL_BYTES = new Uint8Array([0xff, 0x0a, 0xfa, 0x13]);
  const accepted: string[] = [];
  let upstream: ReturnType<typeof Bun.serve>;

  const _setLocalImages = async (enabled: boolean): Promise<void> => {
    const { clearServerSettingsCache, updateInstanceSettings } = await import(
      "../../src/server/utils/settings/server-settings"
    );
    await updateInstanceSettings({
      imageProxyAllowLocal: enabled,
      imageProxyAllowList: enabled ? "127.0.0.1" : "",
    });
    clearServerSettingsCache();
  };

  const _proxied = async (accept: string): Promise<Response> => {
    const { buildSignedProxyUrl } = await import("../../src/server/utils/net/proxy-sign");
    const signed = buildSignedProxyUrl(`http://127.0.0.1:${upstream.port}/photo`);
    return proxyRouter.request(
      new Request(`http://localhost${signed}`, { headers: { Accept: accept } }),
    );
  };

  beforeAll(async () => {
    upstream = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (req) => {
        accepted.push(req.headers.get("accept") ?? "");
        return new Response(JXL_BYTES, { headers: { "Content-Type": "image/jxl" } });
      },
    });
    await _setLocalImages(true);
  });

  afterAll(async () => {
    await upstream.stop(true);
    await _setLocalImages(false);
  });

  test("a jxl image is served with its own type and extension", async () => {
    const res = await _proxied("image/jxl,image/*");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jxl");
    expect(res.headers.get("content-disposition")).toContain("photo.jxl");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JXL_BYTES);
  });

  test("jxl is only asked for when the browser can show it", async () => {
    accepted.length = 0;
    const withJxl = await _proxied("image/jxl,image/avif,image/*");
    await _proxied("image/avif,image/*");
    expect(accepted[0]).toContain("image/jxl");
    expect(accepted[1]).not.toContain("image/jxl");
    expect(withJxl.headers.get("vary")).toBe("Accept");
  });
});
