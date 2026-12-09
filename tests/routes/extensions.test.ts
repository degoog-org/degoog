import { describe, test, expect, beforeAll } from "bun:test";
import { addPluginCss } from "../../src/server/utils/extension-support/plugin-assets";
import { cssVersion } from "../../src/server/utils/net/cache-control";

let extensionsRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

beforeAll(async () => {
  const mod = await import("../../src/server/routes/extensions/extensions");
  extensionsRouter = mod.default;
});

describe("routes/extensions", () => {
  test("GET /api/extensions returns 200 and engines, plugins, themes", async () => {
    const res = await extensionsRouter.request(
      "http://localhost/api/extensions",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("engines");
    expect(body).toHaveProperty("plugins");
    expect(body).toHaveProperty("themes");
    expect(Array.isArray(body.engines)).toBe(true);
  });

  test("GET /api/extensions?type=engine returns only engines", async () => {
    const res = await extensionsRouter.request(
      "http://localhost/api/extensions?type=engine",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("engines");
    expect(body).not.toHaveProperty("plugins");
    expect(body).not.toHaveProperty("themes");
    expect(Array.isArray(body.engines)).toBe(true);
  });

  test("GET /api/extensions?type=transports accepts the plural group key", async () => {
    const res = await extensionsRouter.request(
      "http://localhost/api/extensions?type=transports",
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("transports");
    expect(body).not.toHaveProperty("engines");
    expect(Array.isArray(body.transports)).toBe(true);
  });

  test("GET /api/extensions?type=bogus returns 400", async () => {
    const res = await extensionsRouter.request(
      "http://localhost/api/extensions?type=bogus",
    );
    expect(res.status).toBe(400);
  });

  test("GET /api/plugins/styles.css returns 200", async () => {
    const res = await extensionsRouter.request(
      "http://localhost/api/plugins/styles.css",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/css");
    expect(res.headers.get("Cache-Control")).toBe("no-cache");
  });

  test("GET /api/plugins/styles.css is kept by the browser at its current version", async () => {
    addPluginCss("cache-test-slot", ".cache-test { color: red; }");
    const url = "http://localhost/api/plugins/styles.css";
    const css = await (await extensionsRouter.request(url)).text();
    expect(css).toContain(".cache-test");
    const current = await extensionsRouter.request(
      `${url}?v=${cssVersion(css)}`,
    );
    expect(current.headers.get("Cache-Control")).toBe(
      "private, max-age=31536000, immutable",
    );
    const stale = await extensionsRouter.request(`${url}?v=000000000000`);
    expect(stale.headers.get("Cache-Control")).toBe("no-cache");
  });
});
