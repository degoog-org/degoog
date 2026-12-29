export const UPSERT_URL = `
  INSERT INTO urls (
    url_norm, url, source_engine, title, snippet,
    thumbnail, image_url, is_gif, duration, extras_json,
    first_seen, last_seen
  ) VALUES (
    $url_norm, $url, $source_engine, $title, $snippet,
    $thumbnail, $image_url, $is_gif, $duration, $extras_json,
    $first_seen, $last_seen
  )
  ON CONFLICT(url_norm) DO UPDATE SET
    last_seen = excluded.last_seen,
    title = CASE WHEN length(urls.title) >= length(excluded.title) THEN urls.title ELSE excluded.title END,
    snippet = CASE WHEN length(urls.snippet) >= length(excluded.snippet) THEN urls.snippet ELSE excluded.snippet END,
    thumbnail = COALESCE(urls.thumbnail, excluded.thumbnail),
    image_url = COALESCE(urls.image_url, excluded.image_url),
    is_gif = COALESCE(urls.is_gif, excluded.is_gif),
    duration = COALESCE(urls.duration, excluded.duration),
    extras_json = CASE WHEN json_valid(urls.extras_json) AND json_valid(excluded.extras_json)
      THEN CASE WHEN json_extract(urls.extras_json, '$.publishedAt') IS NULL
          AND json_extract(excluded.extras_json, '$.publishedAt') IS NOT NULL
        THEN json_set(urls.extras_json, '$.publishedAt', json_extract(excluded.extras_json, '$.publishedAt'))
        ELSE urls.extras_json END
      ELSE COALESCE(urls.extras_json, excluded.extras_json) END
  RETURNING id, title, snippet, url
`;

export const UPSERT_HIT = `
  INSERT INTO query_hits (
    query_norm, engine_type, url_id, best_position, pos_sum, hit_count,
    sources_json, filters_json, meta_json, first_seen, last_seen
  )
  VALUES (
    $query_norm, $engine_type, $url_id, $best_position, $best_position, 1,
    $sources_json, $filters_json, $meta_json, $first_seen, $last_seen
  )
  ON CONFLICT(query_norm, engine_type, url_id) DO UPDATE SET
    last_seen = excluded.last_seen,
    best_position = MIN(query_hits.best_position, excluded.best_position),
    pos_sum = CASE
      WHEN query_hits.hit_count >= $window
      THEN (query_hits.pos_sum * ($window - 1) / query_hits.hit_count) + excluded.pos_sum
      ELSE query_hits.pos_sum + excluded.pos_sum
    END,
    hit_count = CASE
      WHEN query_hits.hit_count >= $window
      THEN $window
      ELSE query_hits.hit_count + 1
    END,
    sources_json = (
      SELECT json_group_array(value) FROM (
        SELECT value FROM json_each(COALESCE(query_hits.sources_json, '[]'))
        UNION
        SELECT value FROM json_each(COALESCE(excluded.sources_json, '[]'))
      )
    ),
    filters_json = COALESCE(NULLIF(excluded.filters_json, ''), query_hits.filters_json),
    meta_json = COALESCE(query_hits.meta_json, excluded.meta_json)
`;

export const IMPORT_URL = `
  INSERT INTO urls (
    url_norm, url, source_engine, title, snippet,
    thumbnail, image_url, is_gif, duration, extras_json,
    first_seen, last_seen
  ) VALUES (
    $url_norm, $url, $source_engine, $title, $snippet,
    $thumbnail, $image_url, $is_gif, $duration, $extras_json,
    $first_seen, $last_seen
  )
  ON CONFLICT(url_norm) DO NOTHING
  RETURNING id
`;

export const IMPORT_HIT = `
  INSERT INTO query_hits (
    query_norm, engine_type, url_id, best_position, pos_sum, hit_count,
    sources_json, filters_json, meta_json, first_seen, last_seen
  )
  VALUES (
    $query_norm, $engine_type, $url_id, $best_position, $pos_sum, $hit_count,
    $sources_json, $filters_json, $meta_json, $first_seen, $last_seen
  )
  ON CONFLICT(query_norm, engine_type, url_id) DO NOTHING
`;

const PAGE_FIELDS = `
  COALESCE(u.url, '') AS url, COALESCE(u.source_engine, '') AS source_engine, COALESCE(u.title, '') AS title,
  COALESCE(u.snippet, '') AS snippet, u.thumbnail, u.image_url, u.is_gif, u.duration, u.extras_json,
  p.data AS packed`;

const BOTH_PLACES = `
  LEFT JOIN urls u ON u.id = h.url_id
  LEFT JOIN pages p ON p.id = h.url_id`;

const IS_SAVED = "COALESCE(u.id, p.id) IS NOT NULL";

export const EXACT_SQL = `
  SELECT ${PAGE_FIELDS}
  FROM query_hits h ${BOTH_PLACES}
  WHERE h.query_norm = ? AND h.engine_type = ? AND ${IS_SAVED}
  ORDER BY (h.pos_sum * 1.0 / h.hit_count) ASC, h.hit_count DESC, h.best_position ASC
  LIMIT ? OFFSET ?
`;

export const EXPORT_PAGES_SQL = `
  SELECT h.query_norm, h.engine_type, COALESCE(u.url_norm, '') AS url_norm, ${PAGE_FIELDS},
         h.first_seen, h.last_seen, NULL AS source_instance,
         h.best_position, h.pos_sum, h.hit_count, h.sources_json, h.filters_json, h.meta_json
  FROM query_hits h ${BOTH_PLACES}
  WHERE ${IS_SAVED}
`;

export const FUZZY_SQL = `
  WITH recent AS (
    SELECT f.rowid AS rid, f.rank AS rank_score, u.last_seen AS last_seen
    FROM urls_fts f
    JOIN urls u ON u.id = f.rowid
    WHERE urls_fts MATCH ?
      AND EXISTS (
        SELECT 1 FROM query_hits h
        WHERE h.url_id = u.id
          AND h.engine_type = ?
          AND h.query_norm != ?
      )
    ORDER BY u.last_seen DESC
    LIMIT ?
  )
  SELECT u.url, u.source_engine, u.title, u.snippet, u.thumbnail,
         u.image_url, u.is_gif, u.duration, u.extras_json
  FROM recent r
  JOIN urls u ON u.id = r.rid
  ORDER BY r.rank_score, r.last_seen DESC
  LIMIT ? OFFSET ?
`;

export const substringSql = (needleCount: number): string => `
  WITH scan AS (
    SELECT id FROM urls ORDER BY id DESC LIMIT ?
  )
  SELECT u.url, u.source_engine, u.title, u.snippet, u.thumbnail,
         u.image_url, u.is_gif, u.duration, u.extras_json
  FROM scan s
  JOIN urls u ON u.id = s.id
  WHERE (${Array.from({ length: needleCount }, () => "(instr(lower(u.title), ?) > 0 OR instr(lower(u.snippet), ?) > 0)").join(" OR ")})
    AND EXISTS (
      SELECT 1 FROM query_hits h
      WHERE h.url_id = u.id
        AND h.engine_type = ?
        AND h.query_norm != ?
    )
  ORDER BY u.last_seen DESC
  LIMIT ? OFFSET ?
`;

const listSql = (where: string): string => `
  WITH chosen AS (
    SELECT h.id, h.query_norm, h.engine_type, h.url_id, h.last_seen, (h.pos_sum * 1.0 / h.hit_count) AS score
    FROM query_hits h ${where}
    ORDER BY h.query_norm ASC, score ASC
    LIMIT $limit OFFSET $offset
  )
  SELECT h.id, h.query_norm, h.engine_type, COALESCE(u.url, '') AS url, COALESCE(u.title, '') AS title,
         COALESCE(u.snippet, '') AS snippet, h.last_seen, h.score, p.data AS packed
  FROM chosen h ${BOTH_PLACES}
  ORDER BY h.query_norm ASC, h.score ASC
`;

const _matchingHits = (hasQueries: boolean): string => `
  SELECT id FROM query_hits
  WHERE ${hasQueries ? "query_norm IN (SELECT value FROM json_each($asked))" : "query_norm LIKE $asked ESCAPE '\\'"}
  UNION
  SELECT id FROM query_hits WHERE url_id IN (SELECT value FROM json_each($ids))
`;

export const listSearchSql = (hasQueries: boolean): string => listSql(`WHERE h.id IN (${_matchingHits(hasQueries)})`);

export const LIST_ALL_SQL = listSql("");

export const countSearchSql = (hasQueries: boolean): string => `SELECT COUNT(*) AS c FROM (${_matchingHits(hasQueries)})`;

export const COUNT_ALL_SQL = "SELECT COUNT(*) AS c FROM query_hits";

export const TYPE_COUNTS_SQL = `
  SELECT (SELECT COUNT(*) FROM query_hits) AS hits,
         (SELECT COUNT(*) FROM urls) AS plain,
         (SELECT COUNT(DISTINCT query_norm) FROM query_hits) AS queries,
         (SELECT COUNT(*) FROM pages) AS packed
`;
