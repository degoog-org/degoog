import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { Hono } from "hono";
import { join } from "path";
import * as sass from "sass";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import {
  initMiddlewareRegistry,
  reloadMiddlewareRegistry,
} from "../../src/server/extensions/middleware/registry";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import {
  getThemeById,
  initThemes,
} from "../../src/server/extensions/themes/registry";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import pages, { buildGandalf } from "../../src/server/routes/pages/pages";
import settingsAuth from "../../src/server/routes/settings/settings-auth";
import { THEME_COOKIE } from "../../src/shared/settings/theme-choice";
import type { ExtensionMeta } from "../../src/server/types/extension";
import { runIntercepts } from "../../src/server/utils/extension-support/run-interceptors";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  getSettings,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";
import { isolateRouteEnv } from "../helpers/route-modules";

const SITE = "http://search.example";
const CALLBACK = "/api/settings/auth/callback";

const GANDALF_FILE = "src/public/themes/degoog-theme/easter-eggs/gandalf.html";
const REFUSED = `<p class="refused-login" role="alert">The login didn't let you in. <a href="/settings">Try again</a></p>`;
const THEME_PAGES = {
  marked: `<main><h1>No</h1>__REFUSED_LOGIN__<pre>marked</pre></main>`,
  unmarked: `<main><pre>unmarked</pre></main>`,
};

const define = (body: string): string =>
  `import { extension } from "degoog";\nexport default extension({ ${body} });`;

const LOGIN = `name: "Company login",
  settingsSchema: [{ key: "server", label: "Server", type: "url" }],
  settingsLogin: {
    url: (request, ctx) => {
      const ask = new URL(request.url).searchParams.get("ask");
      if (ask === "throw") throw new Error("Zzyzx");
      if (ask === "script") return "javascript:alert(1)";
      if (ask === "cookie") return new Response(null, { status: 302, headers: { Location: "https://id.example/", "Set-Cookie": "state=1" } });
      return ctx.settings.server + "/login?back=" + encodeURIComponent(ctx.callbackUrl);
    },
    check: (request) => {
      const code = new URL(request.url).searchParams.get("code");
      const answers = { yes: true, no: false, text: "true", one: 1, object: { ok: false }, error: new Error("Zzyzx"), list: [true], response: new Response("ok") };
      if (code === "throw") throw new Error("Zzyzx");
      return code === "later" ? Promise.resolve(true) : answers[code];
    },
  }`;

let folders: PluginFolders;
let restoreEnv: () => void;
let cookie = "";
const themesBefore = process.env.DEGOOG_THEMES_DIR;
const warn = spyOn(logger, "warn").mockImplementation(() => {});

const app = new Hono()
  .route("/", extensionRoutes)
  .route("/", settingsAuth)
  .route("/", pages);

const ask = (path: string, init: RequestInit = {}): Promise<Response> =>
  Promise.resolve(app.request(`${SITE}${path}`, init));

const told = (words: RegExp): string[] =>
  warn.mock.calls
    .map((args) => args.map(String).join(" "))
    .filter((line) => words.test(line));

const cardOf = async (id: string): Promise<ExtensionMeta | undefined> => {
  const { plugins } = (await (
    await ask("/api/extensions", { headers: { Cookie: cookie } })
  ).json()) as { plugins: ExtensionMeta[] };
  return plugins.find((plugin) => plugin.id === id);
};

const save = (body: object, given = cookie): Promise<Response> =>
  ask("/api/extensions/login-command/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: given },
    body: JSON.stringify(body),
  });

const addThemes = async (): Promise<void> => {
  const dir = join(process.env.DEGOOG_DATA_DIR!, "themes");
  process.env.DEGOOG_THEMES_DIR = dir;
  for (const [name, page] of Object.entries(THEME_PAGES)) {
    await mkdir(join(dir, name), { recursive: true });
    await writeFile(
      join(dir, name, "theme.json"),
      JSON.stringify({ name, html: { gandalf: "gandalf.html" } }),
    );
    await writeFile(join(dir, name, "gandalf.html"), page);
  }
  await initThemes();
};

const refusedPage = async (theme = ""): Promise<string> =>
  (
    await ask("/settings?login=refused", {
      headers: { Cookie: `${THEME_COOKIE}=${theme}` },
    })
  ).text();

const gate = async (): Promise<unknown> =>
  (await getSettings("middleware")).settingsGate;

beforeAll(async () => {
  restoreEnv = isolateRouteEnv("degoog-login-", {
    DEGOOG_DANGEROUSLY_NO_PASSWORD: "true",
  });
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "login/index.jsx": define(LOGIN),
    "panel/index.jsx": define(
      `name: "P", slot: { position: "home", execute: () => null }, settingsLogin: { url: () => "/", check: () => false }`,
    ),
    "half/index.jsx": define(`name: "N", settingsLogin: { url: () => "/" }`),
    "nosy/index.jsx": define(
      `name: "I", interceptor: { intercept: async (query) => query.nope.nope }`,
    ),
    "empty/index.jsx": define(
      `name: "E", interceptor: { intercept: async () => {} }`,
    ),
  });
  await initPlugins();
  await initSlotPlugins();
  await initInterceptors();
  await initMiddlewareRegistry();
  await initPluginRoutes();
  await addThemes();
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
  prunePluginAssets(folders.dir);
  if (themesBefore === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = themesBefore;
  restoreEnv();
  await initThemes();
});

describe("settingsLogin", () => {
  test("its card has the switch, off, without a command and without the author writing it", async () => {
    const card = (await cardOf("login-command"))!;
    expect(card).toMatchObject({
      displayName: "Company login",
      pluginType: "login",
    });
    expect(card.settingsSchema.map(({ key }) => key)).toEqual([
      "server",
      "useAsSettingsGate",
    ]);
    expect(card.settings.useAsSettingsGate).toBe("false");
    expect(
      (await cardOf("panel-slot"))!.settingsSchema.map(({ key }) => key),
    ).toContain("useAsSettingsGate");
    expect(await cardOf("panel-command")).toBeUndefined();
    expect((await ask("/settings")).status).toBe(200);
  });

  test("switched on, Settings sends people to the login with the way back", async () => {
    expect(
      (await save({ server: "https://id.example", useAsSettingsGate: "true" }))
        .status,
    ).toBe(200);
    expect(await gate()).toBe("plugin:login-middleware");
    const back = encodeURIComponent(`${SITE}${CALLBACK}`);
    for (const page of ["/settings", "/settings/plugins"]) {
      const response = await ask(page);
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        `https://id.example/login?back=${back}`,
      );
    }
    expect(await (await ask("/api/settings/auth")).json()).toEqual({
      required: true,
      valid: false,
      loginUrl: "/settings",
    });
  });

  test("a Response is sent as it is, and doesn't sign anybody in", async () => {
    const started = await ask("/settings?ask=cookie");
    expect(started.headers.get("set-cookie")).toBe("state=1");
    const checked = await ask(`${CALLBACK}?code=response`);
    expect(await checked.text()).toBe("ok");
    expect(checked.headers.get("set-cookie")).toBeNull();
  });

  test("nothing but true opens Settings", async () => {
    for (const code of [
      "no",
      "text",
      "one",
      "object",
      "error",
      "list",
      "throw",
      "nothing",
    ]) {
      const response = await ask(`${CALLBACK}?code=${code}`);
      expect([code, response.headers.get("set-cookie")]).toEqual([code, null]);
      expect(response.headers.get("location")).toBe("/settings?login=refused");
    }
    const refused = await ask("/settings?login=refused");
    expect(refused.status).toBe(403);
    expect(refused.headers.get("location")).toBeNull();
    expect(await refused.text()).toContain(
      `The login didn't let you in. <a href="/settings">Try again</a></p>`,
    );
    const gandalf = await buildGandalf({ locale: "en", theme: null });
    expect(gandalf).toContain("Gandalf");
    expect(gandalf).not.toMatch(/REFUSED_LOGIN|class="refused-login"/);
    expect((await save({ server: "https://evil.example" }, "")).status).toBe(
      401,
    );
  });

  test("the refused line sits right behind Gandalf, and the file anybody can open has no marker", async () => {
    const file = await Bun.file(GANDALF_FILE).text();
    expect(file).not.toMatch(/__[A-Z_]+__/);
    expect(file.split("</pre>")).toHaveLength(2);
    expect(await refusedPage()).toContain(
      file.replace("</pre>", () => `</pre>${REFUSED}`),
    );
    expect(await buildGandalf({ locale: "en", theme: null })).toContain(file);
  });

  test("a theme's own Gandalf gets the line at its marker, or at the end without one", async () => {
    expect(await refusedPage("marked")).toContain(
      THEME_PAGES.marked.replace("__REFUSED_LOGIN__", () => REFUSED),
    );
    expect(await refusedPage("unmarked")).toContain(
      `${THEME_PAGES.unmarked}${REFUSED}`,
    );
    for (const [name, page] of Object.entries(THEME_PAGES)) {
      const gandalf = await buildGandalf({
        locale: "en",
        theme: getThemeById(name),
      });
      expect(gandalf).toContain(page.replace("__REFUSED_LOGIN__", ""));
    }
  });

  test("an address that isn't one, or a failure, keeps it shut", async () => {
    for (const way of ["throw", "script"])
      expect((await ask(`/settings?ask=${way}`)).status).toBe(403);
  });

  test("a posted password doesn't help", async () => {
    const response = await ask("/api/settings/auth", {
      method: "POST",
      body: `{"password":""}`,
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("the log says what went wrong once, and never what was in the address", () => {
    expect(told(/login: settingsLogin/).sort()).toEqual([
      expect.stringMatching(
        /check failed with an Error at index\.jsx:\d+, so nobody can log in with it/,
      ),
      expect.stringContaining(
        "check gave back number. Only true lets somebody in",
      ),
      expect.stringContaining(
        "check gave back object. Only true lets somebody in",
      ),
      expect.stringContaining(
        "check gave back string. Only true lets somebody in",
      ),
      expect.stringContaining(
        "check gave back undefined. Only true lets somebody in",
      ),
      expect.stringMatching(
        /url failed with an Error at index\.jsx:\d+, so nobody can log in with it/,
      ),
      expect.stringContaining("url has to give back an address"),
    ]);
    expect(told(/Zzyzx|code=|id\.example/)).toEqual([]);
    expect(told(/needs a check function/)).toHaveLength(1);
  });

  test("true lets somebody in, and a page of degoog's own opens Settings, so the browser sends the cookie along", async () => {
    for (const code of ["later", "yes"]) {
      const response = await ask(`${CALLBACK}?code=${code}`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(
        `<meta http-equiv="refresh" content="0;url=/settings">`,
      );
      cookie = response.headers.get("set-cookie")!.split(";")[0];
      expect(
        await (
          await ask("/api/settings/auth", { headers: { Cookie: cookie } })
        ).json(),
      ).toMatchObject({ valid: true });
      expect(
        (await ask("/settings", { headers: { Cookie: cookie } })).status,
      ).toBe(200);
    }
  });

  test("with its card switched off nobody gets in with it, and a password opens Settings", async () => {
    const callback = async (): Promise<string | null> =>
      (await ask(`${CALLBACK}?code=yes`)).headers.get("set-cookie");
    const state = async (): Promise<unknown> =>
      (await ask("/api/settings/auth")).json();
    const post = (password: string): Promise<Response> =>
      ask("/api/settings/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

    await save({ disabled: "true" });
    expect(await gate()).toBe("plugin:login-middleware");
    expect(await callback()).toBeNull();
    expect(await state()).toMatchObject({
      valid: false,
      error: "auth-misconfigured",
    });
    expect((await save({ server: "https://evil.example" }, "")).status).toBe(
      401,
    );

    process.env.DEGOOG_SETTINGS_PASSWORDS = "opensesame";
    delete process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD;
    try {
      const page = await ask("/settings");
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("settings-auth-form");
      expect(await state()).toEqual({ required: true, valid: false });
      expect(await callback()).toBeNull();
      expect((await post("wrong")).status).toBe(401);
      expect((await post("opensesame")).headers.get("set-cookie")).toContain(
        "settings-token=",
      );
    } finally {
      process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD = "true";
      delete process.env.DEGOOG_SETTINGS_PASSWORDS;
    }

    await save({ disabled: "" });
    expect((await ask("/settings")).status).toBe(302);
    expect(await callback()).toContain("settings-token=");
  });

  test("another setting leaves it on, and its own switch turns it off", async () => {
    await save({ priority: "1" });
    expect(await gate()).toBe("plugin:login-middleware");
    expect((await ask("/settings")).status).toBe(302);
    expect((await cardOf("login-command"))!.settings.useAsSettingsGate).toBe(
      "true",
    );
    await save({ useAsSettingsGate: "" });
    expect(await gate()).toBe("");
    await save({ useAsSettingsGate: "true" });
  });

  test("removed while it's on, Settings stays shut, and a password opens it", async () => {
    await rm(join(folders.dir, "login"), { recursive: true });
    await reloadMiddlewareRegistry();
    expect(await (await ask("/api/settings/auth")).json()).toMatchObject({
      valid: false,
      error: "auth-misconfigured",
    });
    const callback = await ask(`${CALLBACK}?code=yes`);
    expect(callback.headers.get("set-cookie")).toBeNull();
    expect((await save({ server: "https://evil.example" }, "")).status).toBe(
      401,
    );
    process.env.DEGOOG_SETTINGS_PASSWORDS = "opensesame";
    delete process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD;
    const post = (password: string): Promise<Response> =>
      ask("/api/settings/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
    expect((await post("wrong")).status).toBe(401);
    expect((await post("opensesame")).headers.get("set-cookie")).toContain("=");
  });
});

test("an old login starts when somebody opens Settings, not a password form", async () => {
  await folders.write({
    "gate/index.js": `export const middleware = { name: "g", handle: (request, { route }) => { if (request.url.includes("ask=throw")) throw new Error("x"); return route === "settings-auth"
      ? Response.json({ loginUrl: "https://id.example/login" }, { headers: { "Set-Cookie": "state=1" } }) : request.url.includes("code=yes") ? { redirect: "/settings?a=1&b=2" } : null; } };`,
  });
  await reloadMiddlewareRegistry();
  await setSettings("middleware", { settingsGate: "plugin:gate-middleware" });
  const response = await ask("/settings");
  expect([response.status, response.headers.get("location")]).toEqual([
    302,
    "https://id.example/login",
  ]);
  expect(response.headers.get("set-cookie")).toBe("state=1");
  expect(await (await ask("/settings?ask=throw")).text()).toContain(
    "settings-auth-form",
  );
  const back = await ask(`${CALLBACK}?code=yes`);
  expect(back.headers.get("set-cookie")).toContain("settings-token=");
  expect(await back.text()).toContain(`content="0;url=/settings?a=1&amp;b=2"`);
  await setSettings("gate-command", { disabled: "true" });
  expect(
    (await ask(`${CALLBACK}?code=yes`)).headers.get("set-cookie"),
  ).toContain("settings-token=");
  const refused = await ask(CALLBACK);
  expect(refused.headers.get("location")).toBe("/settings?login=refused");
  expect((await ask("/settings?login=refused")).status).toBe(403);
});

test("an interceptor that fails says so once, with the line and without what was searched", async () => {
  for (const query of ["Zzyzxville", "Zzyzxville again"])
    expect((await runIntercepts(query)).query).toBe(query);
  const lines = told(/nosy:|empty:/).sort();
  expect(lines).toEqual([
    expect.stringContaining("empty: the interceptor gave back nothing"),
    expect.stringMatching(
      /nosy: the interceptor failed with a TypeError at index\.jsx:2, so the search goes on without it/,
    ),
  ]);
  expect(lines.join()).not.toContain("Zzyzx");
});

test("the line about a refused login has its look without any new plugin", () => {
  const { css } = sass.compile("src/styles/style.scss", {
    silenceDeprecations: ["import"],
  });
  expect(css).toMatch(/\.refused-login \{[^}]*text-align: center/);
});
