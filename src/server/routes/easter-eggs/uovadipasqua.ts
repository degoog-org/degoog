import { Hono } from "hono";
import {
  getUovadipasquaAssetPath,
  listUovadipasquaClientStorageBindings,
  matchUovadipasqua,
  findUovadipasquaRoute,
} from "../../extensions/uovadipasqua/registry";
import { logger } from "../../utils/logger";
import { routeSuffix } from "../../utils/net/route-path";
import { readObjectBody } from "../../utils/net/hono";
import { openRouteGate, publicBodyLimit } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { EGG_MATCH_BODY, EGG_MATCH_QUERY } from "../../utils/api-docs/shapes/misc";

const router = new Hono();

router.get(
  "/api/uovadipasqua/client-storage",
  apiDoc({ access: "public", response: "json" }),
  (c) => {
    const bindings = listUovadipasquaClientStorageBindings();
    return c.json({ bindings });
  },
);

router.get(
  "/api/uovadipasqua/match",
  apiDoc({ access: "public", query: EGG_MATCH_QUERY, response: "json" }),
  (c) => {
    const query = c.req.query("q") ?? "";
    const matches = matchUovadipasqua(query);
    return c.json({ matches });
  },
);

router.post(
  "/api/uovadipasqua/match",
  apiDoc({ access: "public", body: EGG_MATCH_BODY, response: "json" }),
  publicBodyLimit,
  async (c) => {
    const body = await readObjectBody<{ query?: unknown }>(c);
    const query = typeof body?.query === "string" ? body.query : "";
    return c.json({ matches: matchUovadipasqua(query) });
  },
);

const CONTENT_TYPES: Record<string, string> = {
  js: "application/javascript",
  css: "text/css",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

router.all("/api/uovadipasqua/:id/*", async (c) => {
  const id = c.req.param("id");
  const suffix = routeSuffix(c.req.path, `/api/uovadipasqua/${id}`);
  const method = c.req.method.toLowerCase();
  const route = findUovadipasquaRoute(id, method, suffix);
  if (!route) return c.notFound();
  const gate = await openRouteGate(c, route, `${method} /api/uovadipasqua/${id}${suffix}`);
  if (gate instanceof Response) return gate;
  try {
    const res = await route.handler(c.req.raw, gate);
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  } catch (err) {
    logger.error(`[uovadipasqua] route error [${id}] ${method} ${suffix}:`, err);
    return c.json({ error: "Route failed" }, 500);
  }
});

router.get("/uovadipasqua/:id/:asset", async (c) => {
  const id = c.req.param("id");
  const asset = c.req.param("asset");
  const filePath = getUovadipasquaAssetPath(id, asset);
  if (!filePath) return c.notFound();
  const file = Bun.file(filePath);
  if (!(await file.exists())) return c.notFound();
  const ext = asset.split(".").pop() ?? "";
  c.header("Content-Type", CONTENT_TYPES[ext] ?? "application/octet-stream");
  c.header("Cache-Control", "no-cache");
  return c.body(await file.arrayBuffer());
});

export default router;
