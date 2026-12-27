import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { initServerKey } from "../../src/server/utils/security/server-key";
import { fakeFaviconProviders, restoreFaviconProviders } from "../helpers/favicon-providers";

let pagesRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

let savedPublic: string | undefined;
let savedSettingsPath: string | undefined;

beforeAll(async () => {
  savedPublic = process.env.DEGOOG_PUBLIC_INSTANCE;
  savedSettingsPath = process.env.DEGOOG_SETTINGS_PATH;

  delete process.env.DEGOOG_PUBLIC_INSTANCE;
  delete process.env.DEGOOG_SETTINGS_PATH;

  await initServerKey();
  const mod = await import(
    `../../src/server/routes/pages/pages?pages-test=${Date.now()}`
  );
  pagesRouter = mod.default;
});

afterAll(() => {
  if (savedPublic !== undefined)
    process.env.DEGOOG_PUBLIC_INSTANCE = savedPublic;
  else delete process.env.DEGOOG_PUBLIC_INSTANCE;
  if (savedSettingsPath !== undefined)
    process.env.DEGOOG_SETTINGS_PATH = savedSettingsPath;
  else delete process.env.DEGOOG_SETTINGS_PATH;
});

describe("routes/pages", () => {
  test("GET / returns 200 and HTML", async () => {
    const res = await pagesRouter.request("http://localhost/");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const text = await res.text();
    expect(text.length).toBeGreaterThan(0);
  });

  test("GET /?q=foo redirects to /search", async () => {
    const res = await pagesRouter.request("http://localhost/?q=foo");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toContain("/search");
  });

  test("GET /search returns 200 and HTML", async () => {
    const res = await pagesRouter.request("http://localhost/search");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
  });

  test("GET /search tells the page whether favicon providers exist", async () => {
    for (const providers of [false, true]) {
      fakeFaviconProviders(providers);
      try {
        const html = await (await pagesRouter.request("http://localhost/search")).text();
        expect(html).toContain(`window.__DEGOOG_FAVICONS__={"providers":${providers}}`);
        expect(html).toContain('"refresh":false');
      } finally {
        restoreFaviconProviders();
      }
    }
  });

  test("GET /settings tells the page whether DEGOOG_I18N forces the language", async () => {
    const keys = ["DEGOOG_I18N", "DEGOOG_SETTINGS_PASSWORDS", "DEGOOG_DANGEROUSLY_NO_PASSWORD"];
    const saved = keys.map((key) => [key, process.env[key]] as const);
    delete process.env.DEGOOG_SETTINGS_PASSWORDS;
    process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD = "true";
    try {
      for (const [forced, expected] of [["", false], ["it", true]] as const) {
        process.env.DEGOOG_I18N = forced;
        const html = await (await pagesRouter.request("http://localhost/settings")).text();
        expect(html).toContain(`window.__DEGOOG_LANGUAGE_FORCED__=${expected}`);
      }
    } finally {
      for (const [key, value] of saved) {
        if (value !== undefined) process.env[key] = value;
        else delete process.env[key];
      }
    }
  });
});
