import { eachEntry, eachPageIn, OWN_ROW_BYTES, readBlock } from "../../words/codec";
import type { PageText } from "../../words/page-words";
import { fitsPiece, isQuick, FEWEST_CHARS_CUT, type Piece } from "../../words/pieces";
import type {
  FoundList,
  FreshList,
  LongerWord,
  PickSpot,
  WordLookup,
  WordStore,
  WordView,
} from "../../words/types";
import type { PgSql } from "./statements";
import type { MaybePacked } from "../../pages/shelf";
import { pgShelf } from "./page-schema";
import { blockTable, ownTable } from "./word-schema";

const LONGER_PER_SEGMENT = 3;
const MOST_BLOCKS = 64;
const ROWS_PER_READ = 1_000;

interface LookupRow {
  kind: "own" | "block" | "longer" | "longer-block";
  asked: string;
  word: string | null;
  docs: string | null;
  data: Uint8Array | null;
}

export class PgWordStore implements WordStore {
  private readonly _common = new Map<number, ReadonlyMap<string, number>>();

  constructor(
    private readonly _sql: PgSql,
    private readonly _schema: string,
    private readonly _shelf = pgShelf(_sql, _schema),
  ) {}

  async view(): Promise<WordView | null> {
    const sql = this._sql;
    const rows = await sql<{ typical_length: number; id: string | null; pages: string | null }[]>`
      SELECT s.typical_length, w.id, w.pages
      FROM ${sql(this._schema)}.word_state s
      LEFT JOIN ${sql(this._schema)}.word_segments w ON w.retired_at IS NULL
      WHERE s.id = 1 AND s.ready
    `;
    if (rows.length === 0) return null;
    const live = rows.filter((r) => r.id !== null).map((r) => ({ id: Number(r.id), pages: Number(r.pages) }));
    await this._loadCommon(live.map((s) => s.id));
    return {
      typicalLength: rows[0].typical_length,
      segments: live.map((s) => ({ ...s, common: this._common.get(s.id) ?? new Map() })),
    };
  }

  private async _loadCommon(live: number[]): Promise<void> {
    const wanted = new Set(live);
    for (const id of this._common.keys()) if (!wanted.has(id)) this._common.delete(id);
    const missing = live.filter((id) => !this._common.has(id));
    if (missing.length === 0) return;
    const rows = await this._sql<{ id: string; common: string }[]>`
      SELECT id, common FROM ${this._sql(this._schema)}.word_segments WHERE id = ANY(${missing}::bigint[])
    `;
    for (const row of rows) this._common.set(Number(row.id), new Map(JSON.parse(row.common) as [string, number][]));
  }

  private _listsSql(id: number, words: string[]) {
    const sql = this._sql;
    const own = sql`${sql(this._schema)}.${sql(ownTable(id))}`;
    const block = sql`${sql(this._schema)}.${sql(blockTable(id))}`;
    return sql`
      SELECT 'own' AS kind, q.word AS asked, o.word, o.docs, o.list AS data
      FROM unnest(${words}::text[]) q(word) JOIN ${own} o ON o.word = q.word COLLATE "C"
      UNION ALL
      SELECT 'block', q.word, NULL, NULL, b.data
      FROM unnest(${words}::text[]) q(word)
      CROSS JOIN LATERAL (
        SELECT data FROM ${block} WHERE first <= q.word COLLATE "C" ORDER BY first DESC LIMIT 1
      ) b
      WHERE NOT EXISTS (SELECT 1 FROM ${own} o WHERE o.word = q.word COLLATE "C")
    `;
  }

  private _longerSql(id: number, prefixes: string[]) {
    const sql = this._sql;
    const own = sql`${sql(this._schema)}.${sql(ownTable(id))}`;
    const block = sql`${sql(this._schema)}.${sql(blockTable(id))}`;
    return sql`
      SELECT 'longer', q.word, o.word, o.docs, NULL::bytea
      FROM unnest(${prefixes}::text[]) q(word)
      CROSS JOIN LATERAL (
        SELECT word, docs FROM ${own}
        WHERE word > q.word COLLATE "C" AND word < (q.word || chr(1114111)) COLLATE "C"
        ORDER BY docs DESC, word LIMIT ${LONGER_PER_SEGMENT}
      ) o
      UNION ALL
      SELECT 'longer-block', q.word, NULL, NULL, b.data
      FROM unnest(${prefixes}::text[]) q(word)
      CROSS JOIN LATERAL (
        SELECT data FROM ${block}
        WHERE first >= COALESCE(
            (SELECT first FROM ${block} WHERE first <= q.word COLLATE "C" ORDER BY first DESC LIMIT 1),
            q.word
          ) COLLATE "C"
          AND first < (q.word || chr(1114111)) COLLATE "C"
        ORDER BY first LIMIT ${MOST_BLOCKS}
      ) b
      WHERE NOT EXISTS (
        SELECT 1 FROM ${own}
        WHERE word > q.word COLLATE "C" AND word < (q.word || chr(1114111)) COLLATE "C"
          AND docs > ${OWN_ROW_BYTES}
        OFFSET ${LONGER_PER_SEGMENT - 1}
      )
    `;
  }

  private async _run(parts: ReturnType<PgWordStore["_listsSql"]>[]): Promise<LookupRow[]> {
    if (parts.length === 0) return [];
    const sql = this._sql;
    const joined = parts.reduce((all, part) => sql`${all} UNION ALL ${part}`);
    return sql<LookupRow[]>`${joined}`;
  }

  private _foundIn(rows: LookupRow[]): FoundList[] {
    const found: FoundList[] = [];
    for (const row of rows) {
      if (row.kind === "own") found.push({ word: row.word!, docs: Number(row.docs), list: row.data });
      if (row.kind !== "block") continue;
      const hit = readBlock(row.data!).find((w) => w.word === row.asked);
      if (hit) found.push(hit);
    }
    return found;
  }

  async lookup(view: WordView, words: string[], prefixes: string[]): Promise<WordLookup> {
    const sql = this._sql;
    const [rows, fresh] = await Promise.all([
      this._run(
        view.segments.flatMap(({ id }) => [
          this._listsSql(id, words),
          ...(prefixes.length ? [this._longerSql(id, prefixes)] : []),
        ]),
      ),
      prefixes.length
        ? sql<{ prefix: string; word: string; docs: string }[]>`
            SELECT q.word AS prefix, f.word, f.docs
            FROM unnest(${prefixes}::text[]) q(word)
            CROSS JOIN LATERAL (
              SELECT word, count(*) AS docs FROM ${sql(this._schema)}.word_fresh
              WHERE word > q.word COLLATE "C" AND word < (q.word || chr(1114111)) COLLATE "C"
              GROUP BY word ORDER BY docs DESC, word LIMIT ${LONGER_PER_SEGMENT}
            ) f`
        : [],
    ]);
    const longer: LongerWord[] = fresh.map((f) => ({ ...f, docs: Number(f.docs) }));
    for (const row of rows) {
      if (row.kind === "longer") longer.push({ prefix: row.asked, word: row.word!, docs: Number(row.docs) });
      if (row.kind !== "longer-block") continue;
      for (const { word, docs } of readBlock(row.data!)) {
        if (word !== row.asked && word.startsWith(row.asked)) longer.push({ prefix: row.asked, word, docs });
      }
    }
    return { lists: this._foundIn(rows), longer };
  }

  async lists(view: WordView, words: string[]): Promise<FoundList[]> {
    return this._foundIn(await this._run(view.segments.map(({ id }) => this._listsSql(id, words))));
  }

  async fresh(words: string[], limit: number): Promise<FreshList[]> {
    if (words.length === 0) return [];
    const rows = await this._sql<{ word: string; pages: string[]; scores: number[] }[]>`
      SELECT q.word, array_agg(f.page) AS pages, array_agg(f.score) AS scores
      FROM unnest(${words}::text[]) q(word)
      CROSS JOIN LATERAL (
        SELECT page, score FROM ${this._sql(this._schema)}.word_fresh
        WHERE word = q.word COLLATE "C" ORDER BY score DESC, page LIMIT ${limit}
      ) f
      GROUP BY q.word
    `;
    return rows.map((r) => ({ word: r.word, pages: r.pages.map(Number), scores: r.scores.map(Number) }));
  }

  async pages(ids: number[]): Promise<PageText[]> {
    const sql = this._sql;
    const rows = await this._shelf.open(await sql<(PageText & MaybePacked)[]>`
      SELECT id, title, snippet, url, NULL::bytea AS packed FROM ${sql(this._schema)}.urls WHERE id = ANY(${ids}::bigint[])
      UNION ALL
      SELECT id, '', '', '', data FROM ${sql(this._schema)}.pages WHERE id = ANY(${ids}::bigint[])
    `);
    return rows.map((r) => ({ ...r, id: Number(r.id) }));
  }

  private _fits({ kind, text }: Piece) {
    const sql = this._sql;
    if (kind === "whole") return sql`word = ${text} COLLATE "C"`;
    if (kind === "start") return sql`word >= ${text} COLLATE "C" AND word < (${text} || chr(1114111)) COLLATE "C"`;
    const found =
      kind === "end" ? sql`right(word, ${[...text].length}::int) = ${text}` : sql`strpos(word, ${text}) > 0`;
    return sql`(${found} OR length(word) >= ${FEWEST_CHARS_CUT}::int)`;
  }

  private _blocks(id: number, piece: Piece, { lane, lanes }: PickSpot) {
    const sql = this._sql;
    const block = sql`${sql(this._schema)}.${sql(blockTable(id))}`;
    if (!isQuick(piece)) {
      return sql<{ data: Uint8Array }[]>`
        SELECT data FROM ${block} WHERE abs(hashtext(first)::bigint) % ${lanes}::int = ${lane}::int
      `;
    }
    const end = piece.kind === "whole" ? piece.text : piece.text + String.fromCodePoint(0x10ffff);
    return sql<{ data: Uint8Array }[]>`
      SELECT data FROM ${block}
      WHERE first >= COALESCE(
          (SELECT first FROM ${block} WHERE first <= ${piece.text} COLLATE "C" ORDER BY first DESC LIMIT 1),
          ${piece.text}
        ) COLLATE "C"
        AND first <= ${end} COLLATE "C"
    `;
  }

  async holders(piece: Piece, spot: PickSpot, visit: (page: number) => void): Promise<boolean> {
    const sql = this._sql;
    const fits = fitsPiece(piece);
    for (const id of spot.segments) {
      if (spot.lane === 0) {
        const own = sql<{ word: string; docs: string; list: Uint8Array }[]>`
          SELECT word, docs, list FROM ${sql(this._schema)}.${sql(ownTable(id))} WHERE ${this._fits(piece)}
        `;
        for await (const rows of own.cursor(ROWS_PER_READ)) {
          for (const { word, docs, list } of rows) {
            if (fits(word) && eachEntry(list, Infinity, visit) < Number(docs)) return false;
          }
        }
      }
      for await (const rows of this._blocks(id, piece, spot).cursor(ROWS_PER_READ)) {
        for (const { data } of rows) if (!eachPageIn(data, fits, visit)) return false;
      }
    }
    if (spot.lane > 0) return true;
    const fresh = sql<{ word: string; page: string }[]>`
      SELECT word, page FROM ${sql(this._schema)}.word_fresh WHERE ${this._fits(piece)}
    `;
    for await (const rows of fresh.cursor(ROWS_PER_READ)) {
      for (const { word, page } of rows) if (fits(word)) visit(Number(page));
    }
    return true;
  }
}
