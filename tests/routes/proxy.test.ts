import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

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
  const originalSettingsFile = process.env.DEGOOG_SERVER_SETTINGS_FILE;
  let settingsDir: string;
  let upstream: ReturnType<typeof Bun.serve>;

  const _clearSettings = async (): Promise<void> => {
    const { clearServerSettingsCache } = await import(
      "../../src/server/utils/settings/server-settings"
    );
    clearServerSettingsCache();
  };

  const _allowLocalImages = async (): Promise<void> => {
    const { updateInstanceSettings } = await import(
      "../../src/server/utils/settings/server-settings"
    );
    await _clearSettings();
    await updateInstanceSettings({
      imageProxyAllowLocal: true,
      imageProxyAllowList: "127.0.0.1",
    });
  };

  const _proxied = async (accept: string, cookie = ""): Promise<Response> => {
    const { buildSignedProxyUrl } = await import("../../src/server/utils/net/proxy-sign");
    const signed = buildSignedProxyUrl(`http://127.0.0.1:${upstream.port}/photo`);
    return proxyRouter.request(
      new Request(`http://localhost${signed}`, { headers: { Accept: accept, Cookie: cookie } }),
    );
  };

  beforeAll(async () => {
    settingsDir = await mkdtemp(join(tmpdir(), "degoog-proxy-jxl-"));
    process.env.DEGOOG_SERVER_SETTINGS_FILE = join(settingsDir, "server-settings.json");
    upstream = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (req) => {
        accepted.push(req.headers.get("accept") ?? "");
        return new Response(JXL_BYTES, { headers: { "Content-Type": "image/jxl" } });
      },
    });
    await _allowLocalImages();
  });

  afterAll(async () => {
    await upstream.stop(true);
    if (originalSettingsFile === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
    else process.env.DEGOOG_SERVER_SETTINGS_FILE = originalSettingsFile;
    await _clearSettings();
    await rm(settingsDir, { recursive: true, force: true });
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

  test("a visitor who opted out never has jxl announced for them", async () => {
    accepted.length = 0;
    const res = await _proxied("image/jxl,image/*", "degoog-jpeg-xl-off=1");
    expect(res.status).toBe(200);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).not.toContain("image/jxl");
  });

  test("the instance switch turns jxl off for everyone", async () => {
    const { updateInstanceSettings } = await import(
      "../../src/server/utils/settings/server-settings"
    );
    await updateInstanceSettings({ imageProxyJpegXl: false });
    accepted.length = 0;
    await _proxied("image/jxl,image/*");
    await updateInstanceSettings({ imageProxyJpegXl: true });
    await _proxied("image/jxl,image/*");
    expect(accepted[0]).not.toContain("image/jxl");
    expect(accepted[1]).toContain("image/jxl");
  });
});
