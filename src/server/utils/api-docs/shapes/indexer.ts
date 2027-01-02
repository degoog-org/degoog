import { decimal, flag, integer, list, record, shape, text } from "../schema";

const INDEX_TYPE = text("index-type", { example: "web" });

const SESSION = text("index-session");

export const INDEX_TYPE_QUERY = shape({ type: INDEX_TYPE }, ["type"]);

export const INDEX_SAMPLE_QUERY = shape(
  { type: INDEX_TYPE, limit: integer("limit", { minimum: 1, maximum: 20, default: 5 }) },
  ["type"],
);

export const INDEX_ROWS_QUERY = shape({
  q: text("index-filter"),
  type: INDEX_TYPE,
  limit: integer("limit", { minimum: 1, default: 20 }),
  page: integer("page", { minimum: 1, default: 1 }),
});

export const INDEX_DELETE_BODY = shape(
  { items: list(shape({ id: integer("index-row-id"), engine_type: INDEX_TYPE }, ["id", "engine_type"]), "index-rows") },
  ["items"],
);

export const INDEX_TYPE_BODY = shape({ type: INDEX_TYPE }, ["type"]);

export const INDEX_IMPORT_BODY = shape(
  { type: INDEX_TYPE, file: text("index-file", { format: "binary" }) },
  ["type", "file"],
);

export const INDEX_CHUNK_QUERY = shape(
  { session: SESSION, start: integer("chunk-start", { minimum: 0 }), end: integer("chunk-end") },
  ["session"],
);

export const INDEX_SESSION_BODY = shape({ session: SESSION }, ["session"]);

export const INDEX_SESSION_HEADERS = shape({ "x-import-session": SESSION }, ["x-import-session"]);

export const INDEX_CHUNK_BODY = text("index-chunk", { format: "binary" });

export const INDEX_CLEAR_BODY = shape({ confirm: flag("confirm", { enum: [true] }) }, ["confirm"]);

export const INDEX_ROWS_RESPONSE = shape({
  rows: list(
    shape({
      id: integer(),
      query_norm: text(),
      engine_type: text(),
      url: text(),
      title: text(),
      snippet: text(),
      last_seen: integer(),
      score: decimal(),
    }),
  ),
  total: integer(),
  page: integer(),
  limit: integer(),
});

export const INDEX_SESSION_RESPONSE = shape({ sessionId: text(), size: integer() });

export const INDEX_STATUS_QUERY = shape({ session: SESSION }, ["session"]);

export const INDEX_STATUS_RESPONSE = shape({ isReady: flag(), size: integer() });

export const INDEX_STATS_RESPONSE = shape({
  totalResults: integer(),
  totalUrls: integer(),
  totalQueries: integer(),
  packedUrls: integer(),
  isCompressed: flag(),
  isKeptByOthers: flag(),
  byType: record(integer()),
  dbSizeBytes: integer(),
  backend: text(),
});
