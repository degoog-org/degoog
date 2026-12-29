import type { Database, Statement } from "bun:sqlite";
import { entriesOf, TYPICAL_LENGTH, type PageText } from "../../words/page-words";
import { FRESH_PAGES_LIMIT, isOutOfStep } from "../../words/job";
import { existsSync } from "fs";
import { logger } from "../../../utils/logger";
import { segmentFile } from "./word-files";
import { WORD_TABLES_DDL } from "./word-schema";
import { RETIRED_GRACE_MS } from "../../words/types";

const SIZE_CHECK_MS = 60 * 60_000;

export function markForBuild(db: Database, everyPageListed = false): void {
  db.query(
    `UPDATE word_state SET build_asked = build_asked + 1, ready = ready AND (? OR EXISTS (SELECT 1 FROM pages)) WHERE id = 1`,
  ).run(everyPageListed ? 1 : 0);
}

function _dropLostLists(db: Database, file: string): void {
  const live = db.query("SELECT id FROM word_segments WHERE retired_at IS NULL").all() as { id: number }[];
  if (live.every(({ id }) => existsSync(segmentFile(file, id)))) return;
  logger.warn("indexer", `word lists for ${file} are missing, building them again`);
  db.exec("DELETE FROM word_segments");
  markForBuild(db);
  db.exec("UPDATE word_state SET ready = 0 WHERE id = 1");
}

export function prepareWords(db: Database, file: string): void {
  for (const ddl of WORD_TABLES_DDL) db.exec(ddl);
  db.query(
    `INSERT OR IGNORE INTO word_state (id, ready, typical_length)
     SELECT 1, NOT EXISTS (SELECT 1 FROM urls) AND NOT EXISTS (SELECT 1 FROM pages), ?`,
  ).run(TYPICAL_LENGTH);
  _dropLostLists(db, file);
  const { unlisted } = db
    .query(
      `SELECT MAX(COALESCE((SELECT MAX(id) FROM urls), 0), COALESCE((SELECT MAX(id) FROM pages), 0)) > MAX(
         COALESCE((SELECT MAX(max_page) FROM word_segments), 0),
         COALESCE((SELECT MAX(page) FROM word_fresh WHERE word = ''), 0)
       ) AS unlisted`,
    )
    .get() as { unlisted: number };
  if (unlisted) markForBuild(db);
}

export const wordsNeedWork = (
  db: Database,
  type: string,
  sizeChecked: Map<string, number>,
): boolean => {
  const state = db.query("SELECT ready, build_asked FROM word_state WHERE id = 1").get() as {
    ready: number;
    build_asked: number;
  };
  if (!state.ready || state.build_asked) return true;
  const { due } = db
    .query(
      `SELECT (SELECT COUNT(*) FROM word_fresh WHERE word = '') >= ?1
         OR EXISTS (SELECT 1 FROM word_segments WHERE retired_at < ?2) AS due`,
    )
    .get(FRESH_PAGES_LIMIT, Date.now() - RETIRED_GRACE_MS) as { due: number };
  if (due) return true;
  if (Date.now() - (sizeChecked.get(type) ?? 0) < SIZE_CHECK_MS) return false;
  sizeChecked.set(type, Date.now());
  const counts = db
    .query(
      `SELECT (SELECT COALESCE(SUM(pages), 0) FROM word_segments WHERE retired_at IS NULL) AS listed,
         (SELECT COUNT(*) FROM word_fresh WHERE word = '') AS fresh,
         (SELECT COUNT(*) FROM urls) + (SELECT COUNT(*) FROM pages) AS saved`,
    )
    .get() as { listed: number; fresh: number; saved: number };
  if (!isOutOfStep(counts)) return false;
  markForBuild(db, counts.listed + counts.fresh >= counts.saved);
  return true;
};

export class FreshWords {
  private readonly _known: Statement;
  private readonly _insert: Statement;
  private readonly _generation: number;
  private readonly _typical: number;

  constructor(db: Database) {
    const state = db.query("SELECT generation, typical_length FROM word_state WHERE id = 1").get() as {
      generation: number;
      typical_length: number;
    };
    this._generation = state.generation;
    this._typical = state.typical_length;
    this._known = db.query("SELECT id, title, snippet, url FROM urls WHERE url_norm = ?");
    this._insert = db.query(
      "INSERT OR IGNORE INTO word_fresh (word, score, page, generation) VALUES (?, ?, ?, ?)",
    );
  }

  known(urlNorm: string): PageText | null {
    return this._known.get(urlNorm) as PageText | null;
  }

  save(page: PageText, before: PageText | null): void {
    if (before && before.title === page.title && before.snippet === page.snippet) return;
    for (const { word, page: id, score } of entriesOf(page, this._typical, before ?? undefined)) {
      this._insert.run(word, score, id, this._generation);
    }
  }
}
