import type { Database, Statement } from "bun:sqlite";
import { entriesOf, TYPICAL_LENGTH, type PageText } from "../../words/page-words";
import { FRESH_PAGES_LIMIT, holdsTooMany } from "../../words/job";
import { WORD_TABLES_DDL } from "./word-schema";

const SIZE_CHECK_MS = 60 * 60_000;

export function markForBuild(db: Database): void {
  db.exec(
    `UPDATE word_state SET needs_build = 1,
       ready = ready AND EXISTS (SELECT 1 FROM word_segments WHERE retired_at IS NULL)
     WHERE id = 1`,
  );
}

export function prepareWords(db: Database): void {
  for (const ddl of WORD_TABLES_DDL) db.exec(ddl);
  db.query(
    `INSERT OR IGNORE INTO word_state (id, ready, typical_length)
     SELECT 1, NOT EXISTS (SELECT 1 FROM urls), ?`,
  ).run(TYPICAL_LENGTH);
  const { unlisted } = db
    .query(
      `SELECT COALESCE((SELECT MAX(id) FROM urls), 0) > MAX(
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
  const state = db.query("SELECT ready, needs_build FROM word_state WHERE id = 1").get() as {
    ready: number;
    needs_build: number;
  };
  if (!state.ready || state.needs_build) return true;
  const { pages } = db.query("SELECT COUNT(*) AS pages FROM word_fresh WHERE word = ''").get() as {
    pages: number;
  };
  if (pages >= FRESH_PAGES_LIMIT) return true;
  if (Date.now() - (sizeChecked.get(type) ?? 0) < SIZE_CHECK_MS) return false;
  sizeChecked.set(type, Date.now());
  const segments = db
    .query("SELECT pages FROM word_segments WHERE retired_at IS NULL")
    .all() as { pages: number }[];
  const { saved } = db.query("SELECT COUNT(*) AS saved FROM urls").get() as { saved: number };
  if (!holdsTooMany({ segments }, saved)) return false;
  markForBuild(db);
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
