import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import enUS from "../../src/locales/en-US.json";
import { API_DOCS_ROUTE, API_PLAYGROUND_ROUTE, type ApiCatalogue, type ApiOperation, type ApiSchema } from "../../src/shared/api-doc";
import { isolateRouteEnv } from "../helpers/route-modules";

const PASSWORD = "playground-password";
const PLUGIN_FOLDER = "playground-probe";

type CoreRoute = { method: string; path: string; doc: { access: string } | null };

let app: Hono;
let token = "";
let coreRoutes: CoreRoute[] = [];
let trapPaths: string[] = [];
let restoreEnv = (): void => {};

const _lookup = (key: string): unknown =>
  key.split(".").reduce<unknown>(
    (node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined),
    enUS,
  );

const _descriptions = (schema: ApiSchema | undefined): string[] => {
  if (!schema) return [];
  return [
    ...(schema.description ? [schema.description] : []),
    ...Object.values(schema.properties ?? {}).flatMap(_descriptions),
    ..._descriptions(schema.items),
    ...(typeof schema.additionalProperties === "object" ? _descriptions(schema.additionalProperties) : []),
    ...(schema.oneOf ?? []).flatMap(_descriptions),
  ];
};

const _catalogue = async (headers: Record<string, string> = { "x-settings-token": token }): Promise<Response> =>
  app.request(`http://localhost${API_PLAYGROUND_ROUTE}`, { headers });

const _setEnabled = async (enabled: boolean): Promise<void> => {
  const { updateInstanceSettings } = await import("../../src/server/utils/settings/server-settings");
  await updateInstanceSettings({ apiPlaygroundEnabled: enabled });
};

beforeAll(async () => {
  restoreEnv = isolateRouteEnv("degoog-api-playground-", { DEGOOG_SETTINGS_PASSWORDS: PASSWORD });
  const globalRouter = (await import("../../src/server/routes")).default;
  const { collectCoreRoutes } = await import("../../src/server/utils/api-docs/core-routes");
  const { getTraps } = await import("../../src/server/extensions/honeypot/registry");
  coreRoutes = collectCoreRoutes(globalRouter) as CoreRoute[];
  trapPaths = getTraps().flatMap((trap) => trap.paths);

  const { registerPluginRoutesFromModule } = await import("../../src/server/extensions/plugin-routes/registry");
  await registerPluginRoutesFromModule(PLUGIN_FOLDER, `/nonexistent/${PLUGIN_FOLDER}`, {
    routes: [
      {
        method: "post",
        path: "/echo",
        auth: true,
        doc: { summary: "Echo it back", body: { type: "object", properties: { text: { type: "string" } } } },
        handler: () => Response.json({ ok: true }),
      },
      { method: "get", path: "/bare", handler: () => Response.json({ ok: true }) },
    ],
  });
  await registerPluginRoutesFromModule("settings", "/nonexistent/settings", {
    routes: [
      { method: "get", path: "/peek", doc: { summary: "A plugin that happens to be called settings" }, handler: () => Response.json({ ok: true }) },
    ],
  });

  app = new Hono();
  app.route("/", (await import("../../src/server/routes/api-docs")).default);
  app.route("/", (await import("../../src/server/routes/settings/settings-auth")).default);
  app.route("/", (await import("../../src/server/routes/settings/settings")).default);
  const login = await app.request("http://localhost/api/settings/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: PASSWORD }),
  });
  token = ((await login.json()) as { token: string }).token;
});

afterAll(() => restoreEnv());

describe("every core API route documents itself", () => {
  test("no /api route ships without an apiDoc", () => {
    const missing = coreRoutes.filter((route) => !route.doc).map((route) => `${route.method} ${route.path}`);
    expect(missing).toEqual([]);
  });

  test("honeypot traps never reach the playground", () => {
    const exposed = coreRoutes.filter((route) => trapPaths.includes(route.path));
    expect(trapPaths.some((path) => path.startsWith("/api/"))).toBe(true);
    expect(exposed).toEqual([]);
  });

  test("every core operation has an English summary", async () => {
    const { coreOperationKey } = await import("../../src/server/utils/api-docs/catalogue");
    const missing = coreRoutes
      .map((route) => `${coreOperationKey(route.method, route.path)}.summary`)
      .filter((key) => typeof _lookup(key) !== "string");
    expect(missing).toEqual([]);
  });

  test("every field description key resolves in en-US", () => {
    const keys = coreRoutes.flatMap((route) => {
      const doc = route.doc as Record<string, ApiSchema | undefined> | null;
      return ["params", "query", "headers", "body", "responseSchema"].flatMap((part) => _descriptions(doc?.[part]));
    });
    const missing = [...new Set(keys)].filter((key) => typeof _lookup(key) !== "string");
    expect(keys.length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});

describe("readApiDoc", () => {
  test("finds the doc through a sub-router with its own error handler", async () => {
    const { apiDoc, readApiDoc } = await import("../../src/server/utils/api-docs/api-doc");
    const sub = new Hono();
    sub.onError((_err, c) => c.text("boom", 500));
    sub.get("/api/probe", apiDoc({ access: "public", response: "text" }), (c) => c.text("ok"));
    const parent = new Hono();
    parent.route("/", sub);
    const docs = parent.routes.map((route) => readApiDoc(route.handler)).filter(Boolean);
    expect(docs).toEqual([{ access: "public", response: "text" }]);
  });

  test("the doc middleware passes requests through untouched", async () => {
    const { apiDoc } = await import("../../src/server/utils/api-docs/api-doc");
    const router = new Hono();
    router.get("/api/probe", apiDoc({ access: "public" }), (c) => c.text(c.req.query("q") ?? ""));
    const res = await router.request("http://localhost/api/probe?q=hello");
    expect(await res.text()).toBe("hello");
  });
});

describe(`GET ${API_PLAYGROUND_ROUTE}`, () => {
  test("refuses anyone without a settings session", async () => {
    await _setEnabled(true);
    expect((await _catalogue({})).status).toBe(401);
  });

  test("answers 404 while the playground is off", async () => {
    await _setEnabled(false);
    expect((await _catalogue()).status).toBe(404);
  });

  describe("when enabled", () => {
    let operations: ApiOperation[] = [];

    beforeAll(async () => {
      await _setEnabled(true);
      const res = await _catalogue();
      expect(res.status).toBe(200);
      operations = ((await res.json()) as ApiCatalogue).operations;
    });

    const _find = (method: string, path: string): ApiOperation | undefined =>
      operations.find((op) => op.method === method && op.path === path);

    test("lists plugin routes under their own folder with the declared doc", () => {
      const echo = _find("POST", `/api/plugin/${PLUGIN_FOLDER}/echo`);
      expect(echo).toMatchObject({
        source: "plugin",
        group: PLUGIN_FOLDER,
        access: "admin",
        documented: true,
        summary: "Echo it back",
      });
      expect(_find("GET", `/api/plugin/${PLUGIN_FOLDER}/bare`)).toMatchObject({
        access: "public",
        documented: false,
      });
    });

    test("fills path params in from the route path", () => {
      const op = operations.find((candidate) => candidate.path === "/api/shortcuts/modules/:file");
      expect(op?.params?.required).toEqual(["file"]);
    });

    test("translates core summaries", () => {
      expect(_find("GET", "/api/search")?.summary).toBe(
        _lookup("api-playground.operations.get-search.summary") as string,
      );
    });

    test("flags easter eggs so the page can hide them", () => {
      expect(_find("GET", "/api/whodis")?.easterEgg).toBe(true);
      expect(_find("GET", "/api/search")?.easterEgg).toBe(false);
    });
  });
});

describe(`GET ${API_DOCS_ROUTE}`, () => {
  const _setSearchKey = async (enabled: boolean): Promise<void> => {
    const { updateInstanceSettings } = await import("../../src/server/utils/settings/server-settings");
    await updateInstanceSettings({ apiKeySearchEnabled: enabled });
  };

  const _docs = async (headers: Record<string, string> = {}): Promise<Response> =>
    app.request(`http://localhost${API_DOCS_ROUTE}`, { headers });

  const _operations = async (headers: Record<string, string> = {}): Promise<ApiOperation[]> => {
    const res = await _docs(headers);
    expect(res.status).toBe(200);
    return ((await res.json()) as ApiCatalogue).operations;
  };

  test("answers without a settings session or the playground", async () => {
    await _setEnabled(false);
    await _setSearchKey(false);
    expect((await _docs()).status).toBe(200);
  });

  test("never describes admin, settings, easter egg or undocumented routes", async () => {
    await _setSearchKey(false);
    const operations = await _operations();
    expect(operations.length).toBeGreaterThan(0);
    expect(operations.filter((op) => op.access === "admin")).toEqual([]);
    expect(operations.filter((op) => op.source === "core" && op.group === "settings")).toEqual([]);
    expect(operations.some((op) => op.path === "/api/plugin/settings/peek")).toBe(true);
    expect(operations.filter((op) => op.easterEgg)).toEqual([]);
    expect(operations.filter((op) => !op.documented)).toEqual([]);
    expect(operations.some((op) => op.path === `/api/plugin/${PLUGIN_FOLDER}/echo`)).toBe(false);
    expect(operations.some((op) => op.path === "/api/search" && op.method === "GET")).toBe(true);
  });

  test("hides behind the search API key when that is switched on", async () => {
    const { getServerKeyHex, initServerKey } = await import("../../src/server/utils/security/server-key");
    await initServerKey();
    await _setSearchKey(true);
    try {
      expect((await _docs()).status).toBe(401);
      expect((await _docs({ Authorization: "Bearer nope" })).status).toBe(401);
      expect((await _operations({ Authorization: `Bearer ${getServerKeyHex()}` })).length).toBeGreaterThan(0);
    } finally {
      await _setSearchKey(false);
    }
  });
});
