import { MOST_QUERIES, type Holding } from "../../pages/scan";
import type postgres from "postgres";
import type { TransactionSql } from "postgres";
import type { IndexerHitRow } from "../../../../shared/indexer";
import type { ExportRow, UrlRow } from "../../types/adapter";
import type { IndexRow } from "../../recorders/default";
import { foldSource, packedPages, thawChanged } from "./page-thaw";
import { canPack, learnFrom, nextIds, rewritePacked } from "./page-save";
import { changesPage, newPage, refreshPage, SEEN_AGAIN_MS, type OpenPage } from "../../pages/touch";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { entriesOf, type WordEntry } from "../../words/page-words";
import { FUZZY_CANDIDATE_CAP, SUBSTRING_SCAN_WINDOW, escapeLike } from "../../shared/terms";

export type PgSql = ReturnType<typeof postgres>;

const PUBLISHED_AT = '"publishedAt":"[0-9-]+"';

interface SavedUrl {
  id: number;
  title: string;
  snippet: string;
  url: string;
}

const _knownUrls = async (
  tx: TransactionSql,
  schema: string,
  rows: IndexRow[],
): Promise<Map<string, SavedUrl>> => {
  const known = await tx<(SavedUrl & { url_norm: string })[]>`
    SELECT url_norm, id, title, snippet, url FROM ${tx(schema)}.urls
    WHERE url_norm = ANY(${[...new Set(rows.map((r) => r.url_norm))]}::text[])
  `;
  return new Map(known.map(({ url_norm, ...page }) => [url_norm, { ...page, id: Number(page.id) }]));
};

const _findUrl = async (tx: TransactionSql, schema: string, urlNorm: string): Promise<SavedUrl> => {
  const [page] = await tx<SavedUrl[]>`
    SELECT id, title, snippet, url FROM ${tx(schema)}.urls WHERE url_norm = ${urlNorm}
  `;
  return { ...page, id: Number(page.id) };
};

const _saveFresh = async (
  tx: TransactionSql,
  schema: string,
  entries: WordEntry[],
  generation: string,
): Promise<void> => {
  if (entries.length === 0) return;
  await tx`
    INSERT INTO ${tx(schema)}.word_fresh (word, score, page, generation)
    SELECT word, score, page, ${generation}::bigint
    FROM unnest(
      ${entries.map((e) => e.word)}::text[],
      ${entries.map((e) => e.score)}::smallint[],
      ${entries.map((e) => e.page)}::bigint[]
    ) AS f(word, score, page)
  `;
};

export const writePgRows = async (
  tx: TransactionSql,
  schema: string,
  rows: IndexRow[],
  now: number,
  window: number,
  withFold = false,
  isPacking = false,
): Promise<void> => {
  const packs = isPacking && (await canPack(tx, schema));
  const [state] = await tx<{ generation: string; typical_length: number }[]>`
    SELECT generation, typical_length FROM ${tx(schema)}.word_state WHERE id = 1 FOR SHARE
  `;
  const packed = packs ? await packedPages(tx, schema, rows, withFold) : await thawChanged(tx, schema, rows, now, withFold);
  const known = await _knownUrls(tx, schema, rows);
  const learnsDate = tx`(urls.extras_json LIKE '{"%'
    AND strpos(urls.extras_json, '"publishedAt":') = 0
    AND EXCLUDED.extras_json ~ ${PUBLISHED_AT})`;
  const entries: WordEntry[] = [];
  const dictionary = packs ? await learnFrom(tx, schema, rows) : null;
  const unseen = new Set(packs ? rows.map((r) => r.url_norm).filter((n) => !packed.has(n) && !known.has(n)) : []);
  const ids = await nextIds(tx, schema, unseen.size);
  const rewritten = new Map<string, OpenPage>();
  for (const row of rows) {
    const earlierPage = packed.get(row.url_norm);
    if (packs && !known.has(row.url_norm) && (!earlierPage || changesPage(earlierPage, row, now))) {
      const page = earlierPage ? refreshPage(earlierPage, row, now) : newPage(ids.pop()!, row, now, now);
      packed.set(row.url_norm, page);
      rewritten.set(row.url_norm, page);
    }
    const still = packed.get(row.url_norm);
    const [saved] = still ? [] : await tx<SavedUrl[]>`
      INSERT INTO ${tx(schema)}.urls (
        url_norm, url, source_engine, title, snippet,
        thumbnail, image_url, is_gif, duration, extras_json,
        first_seen, last_seen${withFold ? tx`, search_fold` : tx``}
      ) VALUES (
        ${row.url_norm}, ${row.url}, ${row.source_engine}, ${row.title}, ${row.snippet},
        ${row.thumbnail}, ${row.image_url}, ${row.is_gif}, ${row.duration}, ${row.extras_json},
        ${now}, ${now}${withFold ? tx`, to_tsvector('simple', ${foldSource(row)})` : tx``}
      )
      ON CONFLICT (url_norm) DO UPDATE SET
        last_seen = EXCLUDED.last_seen,${withFold ? tx`
        search_fold = EXCLUDED.search_fold,` : tx``}
        title = CASE WHEN length(urls.title) >= length(EXCLUDED.title) THEN urls.title ELSE EXCLUDED.title END,
        snippet = CASE WHEN length(urls.snippet) >= length(EXCLUDED.snippet) THEN urls.snippet ELSE EXCLUDED.snippet END,
        thumbnail = COALESCE(urls.thumbnail, EXCLUDED.thumbnail),
        image_url = COALESCE(urls.image_url, EXCLUDED.image_url),
        is_gif = COALESCE(urls.is_gif, EXCLUDED.is_gif),
        duration = COALESCE(urls.duration, EXCLUDED.duration),
        extras_json = CASE WHEN ${learnsDate}
          THEN '{' || substring(EXCLUDED.extras_json from ${PUBLISHED_AT}) || ',' || substr(urls.extras_json, 2)
          ELSE COALESCE(urls.extras_json, EXCLUDED.extras_json) END
      WHERE urls.last_seen < EXCLUDED.last_seen - ${SEEN_AGAIN_MS}
        OR length(urls.title) < length(EXCLUDED.title)
        OR length(urls.snippet) < length(EXCLUDED.snippet)
        ${withFold ? tx`OR urls.search_fold IS NULL` : tx``}
        OR (urls.thumbnail IS NULL AND EXCLUDED.thumbnail IS NOT NULL)
        OR (urls.image_url IS NULL AND EXCLUDED.image_url IS NOT NULL)
        OR (urls.is_gif IS NULL AND EXCLUDED.is_gif IS NOT NULL)
        OR (urls.duration IS NULL AND EXCLUDED.duration IS NOT NULL)
        OR (urls.extras_json IS NULL AND EXCLUDED.extras_json IS NOT NULL)
        OR ${learnsDate}
      RETURNING id, title, snippet, url
    `;
    const earlier = packs && still ? earlierPage : still ?? known.get(row.url_norm);
    const urlRow = saved
      ? { ...saved, id: Number(saved.id) }
      : (still ?? earlier ?? (await _findUrl(tx, schema, row.url_norm)));
    const before = earlier?.id === urlRow.id ? earlier : undefined;
    if (!before || before.title !== urlRow.title || before.snippet !== urlRow.snippet) {
      entries.push(...entriesOf(urlRow, state.typical_length, before));
    }
    if (!still) known.set(row.url_norm, urlRow);
    if (
      withFold &&
      saved &&
      (urlRow.title !== row.title || urlRow.snippet !== row.snippet || urlRow.url !== row.url)
    ) {
      await tx`
        UPDATE ${tx(schema)}.urls
        SET search_fold = to_tsvector('simple', ${foldSource(urlRow)})
        WHERE id = ${urlRow.id}
      `;
    }
    await tx`
      INSERT INTO ${tx(schema)}.query_hits
        (query_norm, engine_type, url_id, best_position, pos_sum, hit_count,
         sources_json, filters_json, meta_json, first_seen, last_seen)
      VALUES
        (${row.query_norm}, ${row.engine_type}, ${urlRow.id}, ${row.position}, ${row.position}, 1,
         ${row.sources_json}, ${row.filters_json}, ${row.meta_json}, ${now}, ${now})
      ON CONFLICT (query_norm, engine_type, url_id) DO UPDATE SET
        last_seen = EXCLUDED.last_seen,
        best_position = LEAST(query_hits.best_position, EXCLUDED.best_position),
        pos_sum = CASE
          WHEN query_hits.hit_count >= ${window}
          THEN (query_hits.pos_sum * (${window} - 1) / query_hits.hit_count) + EXCLUDED.pos_sum
          ELSE query_hits.pos_sum + EXCLUDED.pos_sum
        END,
        hit_count = CASE
          WHEN query_hits.hit_count >= ${window}
          THEN ${window}
          ELSE query_hits.hit_count + 1
        END,
        sources_json = (
          SELECT COALESCE(jsonb_agg(DISTINCT v)::text, '[]')
          FROM (
            SELECT jsonb_array_elements_text(COALESCE(query_hits.sources_json::jsonb, '[]'::jsonb)) AS v
            UNION
            SELECT jsonb_array_elements_text(COALESCE(EXCLUDED.sources_json::jsonb, '[]'::jsonb))
          ) s
        ),
        filters_json = COALESCE(NULLIF(EXCLUDED.filters_json, ''), query_hits.filters_json),
        meta_json = COALESCE(query_hits.meta_json, EXCLUDED.meta_json)
    `;
  }
  await rewritePacked(tx, schema, [...rewritten.values()], dictionary);
  await _saveFresh(tx, schema, entries, state.generation);
};

const _pageFields = (sql: PgSql) => sql`
  COALESCE(u.url, '') AS url, COALESCE(u.source_engine, '') AS source_engine,
  COALESCE(u.title, '') AS title, COALESCE(u.snippet, '') AS snippet, u.thumbnail,
  u.image_url, u.is_gif, u.duration, u.extras_json, p.data AS packed`;

const _bothPlaces = (sql: PgSql, schema: string, id: ReturnType<PgSql>) => sql`
  LEFT JOIN ${sql(schema)}.urls u ON u.id = ${id}
  LEFT JOIN ${sql(schema)}.pages p ON p.id = ${id}`;

export const selectExact = async (
  sql: PgSql,
  shelf: DictionaryShelf,
  schema: string,
  type: string,
  queryNorm: string,
  limit: number,
  offset: number,
): Promise<UrlRow[]> =>
  shelf.open(await sql<(UrlRow & MaybePacked)[]>`
    SELECT ${_pageFields(sql)}
    FROM ${sql(schema)}.query_hits h
    ${_bothPlaces(sql, schema, sql`h.url_id`)}
    WHERE h.query_norm = ${queryNorm} AND h.engine_type = ${type} AND COALESCE(u.id, p.id) IS NOT NULL
    ORDER BY (h.pos_sum::float / h.hit_count) ASC, h.hit_count DESC, h.best_position ASC
    LIMIT ${limit} OFFSET ${offset}
  `);

export const selectByIds = async (
  sql: PgSql,
  shelf: DictionaryShelf,
  schema: string,
  ids: number[],
): Promise<UrlRow[]> => {
  if (ids.length === 0) return [];
  return shelf.open(await sql<(UrlRow & MaybePacked)[]>`
    SELECT ${_pageFields(sql)}
    FROM unnest(${ids}::bigint[]) WITH ORDINALITY AS wanted(id, place)
    ${_bothPlaces(sql, schema, sql`wanted.id`)}
    WHERE COALESCE(u.id, p.id) IS NOT NULL
    ORDER BY wanted.place
  `);
};

export const selectFuzzy = (
  sql: PgSql,
  schema: string,
  type: string,
  queryNorm: string,
  pgExpr: string,
  limit: number,
  offset: number,
  foldExpr: string | null = null,
) =>
  sql<UrlRow[]>`
    WITH recent AS (
      SELECT u.url, u.source_engine, u.title, u.snippet, u.thumbnail,
             u.image_url, u.is_gif, u.duration, u.extras_json,
             ${foldExpr === null
               ? sql`ts_rank(u.search_vec, to_tsquery('simple', ${pgExpr}))`
               : sql`GREATEST(
                   ts_rank(u.search_vec, to_tsquery('simple', ${pgExpr})),
                   ts_rank(COALESCE(u.search_fold, ''::tsvector), to_tsquery('simple', ${foldExpr}))
                 )`} AS rank_score,
             u.last_seen
      FROM ${sql(schema)}.urls u
      WHERE ${foldExpr === null
        ? sql`u.search_vec @@ to_tsquery('simple', ${pgExpr})`
        : sql`(u.search_vec @@ to_tsquery('simple', ${pgExpr})
               OR u.search_fold @@ to_tsquery('simple', ${foldExpr}))`}
        AND EXISTS (
          SELECT 1 FROM ${sql(schema)}.query_hits h
          WHERE h.url_id = u.id
            AND h.engine_type = ${type}
            AND h.query_norm != ${queryNorm}
        )
      ORDER BY u.last_seen DESC
      LIMIT ${FUZZY_CANDIDATE_CAP}
    )
    SELECT url, source_engine, title, snippet, thumbnail,
           image_url, is_gif, duration, extras_json
    FROM recent
    ORDER BY rank_score DESC, last_seen DESC
    LIMIT ${limit} OFFSET ${offset}
  `;

export const selectSubstring = (
  sql: PgSql,
  schema: string,
  type: string,
  queryNorm: string,
  needles: string[],
  limit: number,
  offset: number,
) => {
  const contains = needles
    .map((n) => sql`(strpos(lower(u.title), ${n}) > 0 OR strpos(lower(u.snippet), ${n}) > 0)`)
    .reduce((acc, clause) => sql`${acc} OR ${clause}`);
  return sql<UrlRow[]>`
    WITH scan AS (
      SELECT id FROM ${sql(schema)}.urls
      ORDER BY id DESC
      LIMIT ${SUBSTRING_SCAN_WINDOW}
    )
    SELECT u.url, u.source_engine, u.title, u.snippet, u.thumbnail,
           u.image_url, u.is_gif, u.duration, u.extras_json
    FROM scan s
    JOIN ${sql(schema)}.urls u ON u.id = s.id
    WHERE (${contains})
      AND EXISTS (
        SELECT 1 FROM ${sql(schema)}.query_hits h
        WHERE h.url_id = u.id
          AND h.engine_type = ${type}
          AND h.query_norm != ${queryNorm}
      )
    ORDER BY u.last_seen DESC
    LIMIT ${limit} OFFSET ${offset}
  `;
};

export const countType = async (sql: PgSql, schema: string) => {
  const [hits] = await sql<{ c: number }[]>`
    SELECT COUNT(*) AS c FROM ${sql(schema)}.query_hits
  `;
  const [urls] = await sql<{ c: number }[]>`
    SELECT (SELECT COUNT(*) FROM ${sql(schema)}.urls) + (SELECT COUNT(*) FROM ${sql(schema)}.pages) AS c
  `;
  const [packed] = await sql<{ c: number }[]>`
    SELECT COUNT(*) AS c FROM ${sql(schema)}.pages
  `;
  const [queries] = await sql<{ c: number }[]>`
    SELECT COUNT(DISTINCT query_norm) AS c FROM ${sql(schema)}.query_hits
  `;
  return {
    hits: Number(hits.c),
    urls: Number(urls.c),
    queries: Number(queries.c),
    packed: Number(packed.c),
  };
};

export const sumSchemaSize = async (sql: PgSql, schemas: string[]): Promise<number> => {
  const [row] = await sql<{ total: string }[]>`
    SELECT COALESCE(SUM(pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(tablename))), 0) AS total
    FROM pg_tables
    WHERE schemaname = ANY(${schemas})
  `;
  return Number(row.total);
};

export const lastPageId = async (sql: PgSql, schema: string): Promise<number> => {
  const [{ last }] = await sql<{ last: string | null }[]>`
    SELECT GREATEST(
      (SELECT max(id) FROM ${sql(schema)}.pages), (SELECT max(id) FROM ${sql(schema)}.urls)
    ) AS last
  `;
  return Number(last ?? 0);
};

export const liveSegments = async (sql: PgSql, schema: string): Promise<number[] | null> => {
  const rows = await sql<{ id: string | null }[]>`
    SELECT w.id FROM ${sql(schema)}.word_state s
    LEFT JOIN ${sql(schema)}.word_segments w ON w.retired_at IS NULL
    WHERE s.id = 1 AND s.ready ORDER BY w.id
  `;
  return rows.length ? rows.flatMap(({ id }) => (id === null ? [] : [Number(id)])) : null;
};

const _holdsQuery = (sql: PgSql, q: string) =>
  sql`lower(query_norm) LIKE ${`%${escapeLike(q)}%`} ESCAPE '\\'`;

export const matchingQueries = async (sql: PgSql, schema: string, q: string): Promise<string[]> => {
  const rows = await sql<{ query_norm: string }[]>`
    SELECT query_norm FROM ${sql(schema)}.query_hits WHERE ${_holdsQuery(sql, q)} LIMIT ${MOST_QUERIES + 1}
  `;
  return rows.map((row) => row.query_norm);
};

const _matchingHits = (sql: PgSql, schema: string, q: string, { pages, queries }: Holding) => sql`
  SELECT id FROM ${sql(schema)}.query_hits
  WHERE ${queries ? sql`query_norm = ANY(${queries}::text[])` : _holdsQuery(sql, q)}
  UNION
  SELECT id FROM ${sql(schema)}.query_hits WHERE url_id = ANY(${pages}::bigint[])
`;

export const listHits = async (
  sql: PgSql,
  shelf: DictionaryShelf,
  schema: string,
  q: string,
  found: Holding,
  limit: number,
  offset: number,
): Promise<IndexerHitRow[]> => {
  const rows = await shelf.open(await sql<(IndexerHitRow & MaybePacked)[]>`
    WITH chosen AS (
      SELECT h.id, h.query_norm, h.engine_type, h.url_id, h.last_seen, (h.pos_sum::float / h.hit_count) AS score
      FROM ${sql(schema)}.query_hits h
      ${q ? sql`WHERE h.id IN (${_matchingHits(sql, schema, q, found)})` : sql``}
      ORDER BY h.query_norm ASC, score ASC
      LIMIT ${limit} OFFSET ${offset}
    )
    SELECT h.id, h.query_norm, h.engine_type, COALESCE(u.url, '') AS url, COALESCE(u.title, '') AS title,
           COALESCE(u.snippet, '') AS snippet, h.last_seen, h.score, p.data AS packed
    FROM chosen h
    ${_bothPlaces(sql, schema, sql`h.url_id`)}
    ORDER BY h.query_norm ASC, h.score ASC
  `, true);
  return rows.map((row) => ({ ...row, id: Number(row.id), last_seen: Number(row.last_seen) }));
};

export const countHits = async (sql: PgSql, schema: string, q: string, found: Holding): Promise<number> => {
  const [row] = await sql<{ c: number }[]>`
    SELECT COUNT(*) AS c
    FROM ${q ? sql`(${_matchingHits(sql, schema, q, found)}) AS found` : sql`${sql(schema)}.query_hits`}
  `;
  return Number(row.c);
};

const _exportFields = (sql: PgSql) => sql`
  h.query_norm, h.engine_type, COALESCE(u.url_norm, '') AS url_norm, ${_pageFields(sql)},
  h.first_seen, h.last_seen, NULL AS source_instance,
  h.best_position, h.pos_sum, h.hit_count, h.sources_json, h.filters_json, h.meta_json`;

export const selectSample = async (
  sql: PgSql,
  shelf: DictionaryShelf,
  schema: string,
  limit: number,
): Promise<ExportRow[]> =>
  shelf.open(await sql<(ExportRow & MaybePacked)[]>`
    SELECT ${_exportFields(sql)}
    FROM ${sql(schema)}.query_hits h
    ${_bothPlaces(sql, schema, sql`h.url_id`)}
    WHERE COALESCE(u.id, p.id) IS NOT NULL
    ORDER BY h.last_seen DESC
    LIMIT ${limit}
  `);

export const exportCursor = (sql: PgSql, schema: string, size: number) =>
  sql<(ExportRow & MaybePacked)[]>`
    SELECT ${_exportFields(sql)}
    FROM ${sql(schema)}.query_hits h
    ${_bothPlaces(sql, schema, sql`h.url_id`)}
    WHERE COALESCE(u.id, p.id) IS NOT NULL
  `.cursor(size);
