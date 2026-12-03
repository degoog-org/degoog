import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { ENGINE_LOGO_MAX_BYTES } from "../../src/server/extensions/engines/engine-logo";
import { CSP_HEADER, SVG_CSP } from "../../src/server/utils/security/content-policy";

let pluginAssetsRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

beforeAll(async () => {
  const mod = await import("../../src/server/routes/extensions/plugin-assets");
  pluginAssetsRouter = mod.default;
});

const SVG_LOGO = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const _previousEnginesDir = process.env.DEGOOG_ENGINES_DIR;
const _enginesRoot = mkdtempSync(join(tmpdir(), "degoog-engine-logos-"));

beforeAll(() => {
  process.env.DEGOOG_ENGINES_DIR = _enginesRoot;
  mkdirSync(join(_enginesRoot, "shiny"));
  writeFileSync(join(_enginesRoot, "shiny", "logo.svg"), SVG_LOGO);
  mkdirSync(join(_enginesRoot, "chonky"));
  writeFileSync(join(_enginesRoot, "chonky", "logo.png"), Buffer.alloc(ENGINE_LOGO_MAX_BYTES + 1));
  writeFileSync(join(_enginesRoot, "logo.svg"), SVG_LOGO);
});

afterAll(() => {
  if (_previousEnginesDir === undefined) delete process.env.DEGOOG_ENGINES_DIR;
  else process.env.DEGOOG_ENGINES_DIR = _previousEnginesDir;
  rmSync(_enginesRoot, { recursive: true, force: true });
});

describe("routes/plugin-assets engine logos", () => {
  test("an engine folder serves its logo with the svg lockdown", async () => {
    const res = await pluginAssetsRouter.request("http://localhost/engines/shiny/logo");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(res.headers.get(CSP_HEADER)).toBe(SVG_CSP);
    expect(await res.text()).toBe(SVG_LOGO);
  });

  test("the engines root, traversal, missing and oversized logos all 404", async () => {
    for (const folder of ["%2e%2F", "..%2F", "..%2F..%2Fetc", "nope", "chonky"]) {
      const res = await pluginAssetsRouter.request(`http://localhost/engines/${folder}/logo`);
      expect(res.status).toBe(404);
    }
  });
});

describe("routes/plugin-assets", () => {
  test("GET /plugins/nonexistent/file.js returns 404", async () => {
    const res = await pluginAssetsRouter.request(
      "http://localhost/plugins/nonexistent/file.js",
    );
    expect(res.status).toBe(404);
  });

  test("encoded traversal returns 404 for plugins and themes alike", async () => {
    for (const path of [
      "/plugins/somefolder/%2e%2e%2f%2e%2e%2fpackage.json",
      "/themes/somefolder/%2e%2e%2fpackage.json",
    ]) {
      const res = await pluginAssetsRouter.request(`http://localhost${path}`);
      expect(res.status).toBe(404);
    }
  });
});
