import type { Database } from "bun:sqlite";
import type { IndexerConfig } from "../../types/config";

export const pruneOrphans = (db: Database): void => {
  for (const table of ["urls", "pages"]) {
    db.exec(`DELETE FROM ${table} WHERE id NOT IN (SELECT url_id FROM query_hits)`);
  }
};

export const runSqlitePrune = (db: Database, cfg: IndexerConfig): void => {
  if (cfg.maxAgeDays > 0) {
    const cutoff = Date.now() - cfg.maxAgeDays * 86_400_000;
    db.prepare("DELETE FROM query_hits WHERE last_seen < ?").run(cutoff);
    pruneOrphans(db);
  }
  if (!cfg.pruneEnabled) return;
  if (cfg.maxHits > 0) {
    const row = db.prepare("SELECT COUNT(*) AS c FROM query_hits").get() as { c: number };
    const excess = row.c - cfg.maxHits;
    if (excess > 0) {
      db.prepare(
        `DELETE FROM query_hits WHERE id IN (
          SELECT id FROM query_hits ORDER BY last_seen ASC LIMIT ?
        )`,
      ).run(excess);
      pruneOrphans(db);
    }
  }
  if (cfg.maxUrls > 0) {
    const row = db.prepare("SELECT (SELECT COUNT(*) FROM urls) + (SELECT COUNT(*) FROM pages) AS c").get() as { c: number };
    const excess = row.c - cfg.maxUrls;
    if (excess > 0) {
      const doomed = db
        .prepare(
          `SELECT id FROM (SELECT id, last_seen FROM urls UNION ALL SELECT id, last_seen FROM pages)
           ORDER BY last_seen ASC LIMIT ?`,
        )
        .all(excess) as { id: number }[];
      const ids = JSON.stringify(doomed.map((r) => r.id));
      for (const [table, column] of [["query_hits", "url_id"], ["urls", "id"], ["pages", "id"]]) {
        db.prepare(`DELETE FROM ${table} WHERE ${column} IN (SELECT value FROM json_each(?))`).run(ids);
      }
    }
  }
};
