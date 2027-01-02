import { Hono, type Context } from "hono";
import { readObjectBody } from "../utils/net/hono";
import { statSync } from "fs";
import { clearAll, sampleRows } from "../indexer/store/admin";
import { countHits, deleteHits, listHits } from "../indexer/store/hits";
import { getStats } from "../indexer/store/stats";
import type { DeleteItem } from "../../shared/indexer";
import { getAdapter, isPostgresMode } from "../indexer/db/factory";
import { discoverTypes } from "../indexer/db/lifecycle";
import { clearTypeCache } from "../extensions/engines/search-types";
import { importFromBuffer, importFromFile } from "../indexer/import/importer";
import { buildSqliteExportFile, exportStream } from "../indexer/export/builder";
import { isSqliteWalEnabled } from "../indexer/adapters/sqlite/journal";
import {
  getExportSession,
  touchExport,
  closeExportSession,
  openImportSession,
  getImportSession,
  appendImportChunk,
  finishImportSession,
  removeImportSession,
  dropImportSession,
} from "../indexer/transfer/sessions";
import { dropPreparing, isPreparing, prepareExport, preparingState } from "../indexer/transfer/prepare";
import { letItTakeItsTime } from "../utils/runtime/server-lifecycle";
import { indexerDbForType } from "../utils/paths";
import { isIndexerOn } from "../indexer/config/load";
import { guardSettingsRoute } from "./settings/settings-auth";
import { applyRateLimit } from "../utils/security/rate-limit";
import { getClientIp } from "../utils/net/request";
import { logger } from "../utils/logger";
import { apiDoc } from "../utils/api-docs/api-doc";
import { OK_RESPONSE } from "../utils/api-docs/shapes/common";
import {
  INDEX_CHUNK_BODY,
  INDEX_CHUNK_QUERY,
  INDEX_CLEAR_BODY,
  INDEX_DELETE_BODY,
  INDEX_IMPORT_BODY,
  INDEX_ROWS_QUERY,
  INDEX_ROWS_RESPONSE,
  INDEX_SAMPLE_QUERY,
  INDEX_SESSION_BODY,
  INDEX_SESSION_HEADERS,
  INDEX_SESSION_RESPONSE,
  INDEX_STATS_RESPONSE,
  INDEX_STATUS_QUERY,
  INDEX_STATUS_RESPONSE,
  INDEX_TYPE_BODY,
  INDEX_TYPE_QUERY,
} from "../utils/api-docs/shapes/indexer";

const router = new Hono();

const EXPORT_COOLDOWN_MS = 60_000;
const EXPORT_START_WAIT_MS = 10_000;
const MAX_ROWS_LIMIT = 100;
const MAX_IMPORT_BYTES = 500 * 1024 * 1024;
const MAX_CHUNK_IMPORT_BYTES = 8 * 1024 * 1024 * 1024;
const MAX_CHUNK_BYTES = 32 * 1024 * 1024;

const _exportCooldown = new Map<string, number>();

const clientKey = (c: Parameters<typeof getClientIp>[0]): string =>
  c.req.header("x-settings-token") ?? getClientIp(c) ?? "unknown";

const _cooldownLeft = (key: string, now: number): number | null => {
  const last = _exportCooldown.get(key) ?? 0;
  return now - last < EXPORT_COOLDOWN_MS
    ? Math.ceil((EXPORT_COOLDOWN_MS - (now - last)) / 1000)
    : null;
};

const _exportSource = async (
  type: string,
): Promise<{ path: string; temporary: boolean; hold: string }> => {
  if (isPostgresMode() || !isSqliteWalEnabled() || !getAdapter().isPlainFile(type)) {
    return { path: await buildSqliteExportFile(type), temporary: true, hold: "" };
  }
  const hold = getAdapter().holdExport(type);
  return { path: indexerDbForType(type), temporary: false, hold };
};

const guardIndexer = async (c: Context, label: string): Promise<Response | null> => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;

  const denied = await guardSettingsRoute(c, label);
  if (denied) return denied;

  if (!(await isIndexerOn())) return c.json({ error: "Indexer is disabled" }, 404);

  return null;
};

router.get(
  "/api/indexer/stats",
  apiDoc({ access: "admin", response: "json", responseSchema: INDEX_STATS_RESPONSE }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/stats");
    if (denied) return denied;

    const stats = await getStats();
    return c.json({ ...stats, totalResults: stats.totalHits });
  },
);

router.get(
  "/api/indexer/types",
  apiDoc({ access: "admin", response: "json" }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/types");
    if (denied) return denied;

    return c.json({ types: discoverTypes() });
  },
);

router.get(
  "/api/indexer/sample",
  apiDoc({ access: "admin", query: INDEX_SAMPLE_QUERY, response: "json" }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/sample");
    if (denied) return denied;

    const type = c.req.query("type")?.trim();
    if (!type) return c.json({ error: "type is required" }, 400);

    const limit = Math.max(
      1,
      Math.min(20, parseInt(c.req.query("limit") ?? "5", 10) || 5),
    );
    return c.json({ rows: await sampleRows(type, limit) });
  },
);

router.get(
  "/api/indexer/rows",
  apiDoc({
    access: "admin",
    query: INDEX_ROWS_QUERY,
    response: "json",
    responseSchema: INDEX_ROWS_RESPONSE,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/rows");
    if (denied) return denied;

    const q = c.req.query("q")?.trim() || undefined;
    const type = c.req.query("type")?.trim() || undefined;
    const limit = Math.max(
      1,
      Math.min(MAX_ROWS_LIMIT, parseInt(c.req.query("limit") ?? "20", 10) || 20),
    );
    const page = Math.max(1, parseInt(c.req.query("page") ?? "1", 10) || 1);
    const offset = (page - 1) * limit;

    const total = await countHits(q, type);
    const rows = await listHits({ q, type, limit, offset });
    return c.json({ rows, total, page, limit });
  },
);

router.post(
  "/api/indexer/rows/delete",
  apiDoc({ access: "admin", body: INDEX_DELETE_BODY, response: "json", destructive: true }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/rows/delete");
    if (denied) return denied;

    const body = await readObjectBody<{ items?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);

    if (!Array.isArray(body.items)) return c.json({ error: "items must be an array" }, 400);

    const items: DeleteItem[] = body.items.filter(
      (it): it is DeleteItem =>
        it !== null &&
        typeof it === "object" &&
        typeof (it as DeleteItem).id === "number" &&
        Number.isInteger((it as DeleteItem).id) &&
        typeof (it as DeleteItem).engine_type === "string",
    );

    if (items.length === 0) return c.json({ error: "No valid items" }, 400);

    try {
      const deleted = await deleteHits(items);
      return c.json({ ok: true, deleted });
    } catch (err) {
      logger.error("indexer", "rows delete failed", err);
      return c.json({ error: "Delete failed" }, 500);
    }
  },
);

router.get(
  "/api/indexer/export",
  apiDoc({ access: "admin", query: INDEX_TYPE_QUERY, response: "binary" }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/export");
    if (denied) return denied;

    const type = c.req.query("type")?.trim();
    if (!type) return c.json({ error: "type is required" }, 400);

    const available = discoverTypes();
    if (!available.includes(type)) return c.json({ error: "Unknown type" }, 404);

    const key = `${clientKey(c)}:${type}`;
    const now = Date.now();
    const retryIn = _cooldownLeft(key, now);
    if (retryIn !== null) {
      return c.json({ error: `Cooldown active. Retry in ${retryIn}s` }, 429);
    }

    letItTakeItsTime(c.req.raw);
    let hold = "";
    try {
      const source = await _exportSource(type);
      hold = source.hold;
      const { path, temporary } = source;
      _exportCooldown.set(key, now);

      const size = statSync(path).size;
      const onRead = hold ? (): void => getAdapter().touchHold(hold) : undefined;
      const onEnd = hold ? (): void => getAdapter().freeExport(hold) : undefined;
      return new Response(
        exportStream(path, { size, removeAfter: temporary, onRead, onEnd }),
        {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(size),
            "Content-Disposition": `attachment; filename="degoog-index-${type}.db"`,
            "Cache-Control": "no-store",
          },
        },
      );
    } catch (err) {
      if (hold) getAdapter().freeExport(hold);
      logger.error("indexer", `export failed for type=${type}`, err);
      return c.json({ error: "Export failed" }, 500);
    }
  },
);

router.post(
  "/api/indexer/import",
  apiDoc({ access: "admin", body: INDEX_IMPORT_BODY, bodyType: "multipart", response: "json" }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/import");
    if (denied) return denied;

    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch (err) {
      logger.debug("indexer", "invalid form data on import", err);
      return c.json({ error: "Invalid form data" }, 400);
    }

    const type = (formData.get("type") as string | null)?.trim();
    if (!type) return c.json({ error: "type is required" }, 400);

    const file = formData.get("file") as File | null;
    if (!file) return c.json({ error: "file is required" }, 400);

    if (file.size > MAX_IMPORT_BYTES) {
      return c.json({ error: "File too large (max 500MB)" }, 413);
    }

    try {
      const buffer = await file.arrayBuffer();
      const result = await importFromBuffer(buffer, type);
      clearTypeCache();
      return c.json({ ok: true, type, ...result });
    } catch (err) {
      logger.error("indexer", `import failed for type=${type}`, err);
      return c.json({ error: "Import failed" }, 500);
    }
  },
);

router.post(
  "/api/indexer/export/start",
  apiDoc({
    access: "admin",
    body: INDEX_TYPE_BODY,
    response: "json",
    responseSchema: INDEX_SESSION_RESPONSE,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/export/start");
    if (denied) return denied;

    const body = await readObjectBody<{ type?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);

    const type = typeof body.type === "string" ? body.type.trim() : "";
    if (!type) return c.json({ error: "type is required" }, 400);
    if (!discoverTypes().includes(type)) return c.json({ error: "Unknown type" }, 404);

    const key = `${clientKey(c)}:${type}`;
    const now = Date.now();
    const retryIn = _cooldownLeft(key, now);
    if (retryIn !== null) {
      return c.json({ error: `Cooldown active. Retry in ${retryIn}s` }, 429);
    }

    if (isPreparing(type)) return c.json({ error: "This download is already being prepared" }, 409);

    _exportCooldown.set(key, now);
    const { id: sessionId, done } = prepareExport(type, async () => {
      try {
        const { path, temporary: cleanup, hold } = await _exportSource(type);
        return { path, cleanup, type, hold, size: statSync(path).size };
      } catch (err) {
        _exportCooldown.delete(key);
        throw err;
      }
    });
    const isBuilt = await Promise.race([done, Bun.sleep(EXPORT_START_WAIT_MS)]);
    if (isBuilt === false) {
      dropPreparing(sessionId);
      return c.json({ error: "Export failed" }, 500);
    }
    return c.json({ sessionId, size: getExportSession(sessionId)?.size });
  },
);

router.get(
  "/api/indexer/export/status",
  apiDoc({
    access: "admin",
    query: INDEX_STATUS_QUERY,
    response: "json",
    responseSchema: INDEX_STATUS_RESPONSE,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/export/status");
    if (denied) return denied;

    const session = c.req.query("session")?.trim() ?? "";
    const ready = getExportSession(session);
    if (ready) return c.json({ isReady: true, size: ready.size });
    const state = preparingState(session);
    if (state === "preparing") return c.json({ isReady: false });
    dropPreparing(session);
    return state ? c.json({ error: "Export failed" }, 500) : c.json({ error: "Unknown session" }, 404);
  },
);

router.get(
  "/api/indexer/export/chunk",
  apiDoc({ access: "admin", query: INDEX_CHUNK_QUERY, response: "binary" }),
  async (c) => {
    const denied = await guardIndexer(c, "GET /api/indexer/export/chunk");
    if (denied) return denied;

    const session = c.req.query("session")?.trim();
    const s = session ? getExportSession(session) : undefined;
    if (!session || !s) return c.json({ error: "Unknown session" }, 404);
    touchExport(session);

    const start = Math.max(0, parseInt(c.req.query("start") ?? "0", 10) || 0);
    const reqEnd = parseInt(c.req.query("end") ?? "", 10);
    const end = Math.min(s.size, Number.isFinite(reqEnd) && reqEnd > 0 ? reqEnd : s.size);
    if (start >= s.size || start >= end) return c.json({ error: "Range out of bounds" }, 416);

    try {
      const buf = await Bun.file(s.path).slice(start, end).arrayBuffer();
      return new Response(buf as unknown as BodyInit, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes ${start}-${end - 1}/${s.size}`,
          "Cache-Control": "no-store",
        },
      });
    } catch (err) {
      logger.error("indexer", "export chunk failed", err);
      return c.json({ error: "Export failed" }, 500);
    }
  },
);

router.post(
  "/api/indexer/export/end",
  apiDoc({
    access: "admin",
    body: INDEX_SESSION_BODY,
    response: "json",
    responseSchema: OK_RESPONSE,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/export/end");
    if (denied) return denied;

    const body = (await readObjectBody<{ session?: unknown }>(c)) ?? {};
    const session = typeof body.session === "string" ? body.session : "";
    if (session) {
      dropPreparing(session);
      closeExportSession(session);
    }
    return c.json({ ok: true });
  },
);

router.post(
  "/api/indexer/import/start",
  apiDoc({
    access: "admin",
    body: INDEX_TYPE_BODY,
    response: "json",
    responseSchema: INDEX_SESSION_RESPONSE,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/import/start");
    if (denied) return denied;

    const body = await readObjectBody<{ type?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);

    const type = typeof body.type === "string" ? body.type.trim() : "";
    if (!type) return c.json({ error: "type is required" }, 400);

    const { id } = openImportSession(type);
    return c.json({ sessionId: id });
  },
);

router.post(
  "/api/indexer/import/chunk",
  apiDoc({
    access: "admin",
    headers: INDEX_SESSION_HEADERS,
    body: INDEX_CHUNK_BODY,
    bodyType: "binary",
    response: "json",
  }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/import/chunk");
    if (denied) return denied;

    const session = c.req.header("x-import-session")?.trim();
    const s = session ? getImportSession(session) : undefined;
    if (!session || !s) return c.json({ error: "Unknown session" }, 404);

    const chunk = await c.req.arrayBuffer();
    if (chunk.byteLength > MAX_CHUNK_BYTES) return c.json({ error: "Chunk too large" }, 413);
    if (s.received + chunk.byteLength > MAX_CHUNK_IMPORT_BYTES) {
      dropImportSession(session);
      return c.json({ error: "File too large" }, 413);
    }

    const received = await appendImportChunk(session, chunk);
    return c.json({ received: received ?? 0 });
  },
);

router.post(
  "/api/indexer/import/complete",
  apiDoc({ access: "admin", body: INDEX_SESSION_BODY, response: "json" }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/import/complete");
    if (denied) return denied;

    const body = await readObjectBody<{ session?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);

    const session = typeof body.session === "string" ? body.session : "";
    const s = session ? getImportSession(session) : undefined;
    if (!session || !s) return c.json({ error: "Unknown session" }, 404);

    const type = s.type;
    try {
      const path = await finishImportSession(session);
      if (!path) return c.json({ error: "Unknown session" }, 404);
      const result = await importFromFile(path, type);
      clearTypeCache();
      removeImportSession(session);
      return c.json({ ok: true, type, ...result });
    } catch (err) {
      dropImportSession(session);
      logger.error("indexer", `import complete failed for type=${type}`, err);
      return c.json({ error: "Import failed" }, 500);
    }
  },
);

router.post(
  "/api/indexer/clear",
  apiDoc({
    access: "admin",
    body: INDEX_CLEAR_BODY,
    response: "json",
    responseSchema: OK_RESPONSE,
    destructive: true,
  }),
  async (c) => {
    const denied = await guardIndexer(c, "POST /api/indexer/clear");
    if (denied) return denied;

    const body = await readObjectBody<{ confirm?: boolean }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    if (body.confirm !== true) return c.json({ error: "Confirmation required" }, 400);

    try {
      await clearAll();
      return c.json({ ok: true });
    } catch (err) {
      logger.error("indexer", "clear failed", err);
      return c.json({ error: "Clear failed" }, 500);
    }
  },
);

export default router;
