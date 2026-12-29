import { isQuick, piecesOf, type Piece } from "../words/pieces";
import { logger } from "../../utils/logger";
import { PageSet } from "./page-set";

const IDS_PER_LOOK = 100_000;
const PAGES_PER_CHECK = 1_000;
const MOST_FOUND = 250_000;
const FEW_ENOUGH = 20_000;
const MOST_TRIES = 3;
const REMEMBER_MS = 60_000;

export const MOST_QUERIES = 50_000;

export interface ScanRequest {
  op: "scan";
  needle: string;
  after: number;
  upTo: number;
}

export interface CheckRequest {
  op: "check";
  needle: string;
  ids: number[];
}

export interface PickRequest {
  op: "pick";
  piece: Piece;
  segments: number[];
  lastId: number;
  lane: number;
  lanes: number;
}

export interface Holding {
  pages: number[];
  queries: string[] | null;
}

export interface PageSource {
  lanes: number;
  lastId(): Promise<number>;
  segments(): Promise<number[] | null>;
  queries(needle: string): Promise<string[] | null>;
  pick(request: PickRequest): Promise<Uint8Array | null>;
  look(request: ScanRequest | CheckRequest): Promise<number[]>;
}

interface Remembered {
  key: string;
  at: number;
  found: Promise<Holding>;
}

export const holdsText = (page: { url: string; title: string }, needle: string): boolean =>
  page.url.toLowerCase().includes(needle) || page.title.toLowerCase().includes(needle);

export const fewQueries = (rows: string[]): string[] | null =>
  rows.length > MOST_QUERIES ? null : [...new Set(rows)];

const _everything = function* (needle: string, lastId: number): Generator<ScanRequest> {
  for (let after = 0; after < lastId; after += IDS_PER_LOOK) {
    yield { op: "scan", needle, after, upTo: after + IDS_PER_LOOK };
  }
};

const _onlyPicked = function* (needle: string, picked: PageSet): Generator<CheckRequest> {
  for (const ids of picked.groups(PAGES_PER_CHECK)) yield { op: "check", needle, ids };
};

const _pickIn = async (
  source: PageSource,
  pieces: Piece[],
  segments: number[],
  lastId: number,
): Promise<PageSet | null> => {
  const ask = async (piece: Piece, lane: number, lanes: number): Promise<PageSet | null> => {
    const bits = await source.pick({ op: "pick", piece, segments, lastId, lane, lanes });
    return bits && new PageSet(bits);
  };
  const quick = await Promise.all(pieces.filter(isQuick).map((piece) => ask(piece, 0, 1)));
  const [picked = null, ...others] = quick.filter((set) => set !== null);
  for (const other of others) picked?.keepOnly(other);
  const [longest] = pieces.filter((piece) => !isQuick(piece)).sort((a, b) => b.text.length - a.text.length);
  if (!longest || (picked && !picked.isOver(FEW_ENOUGH))) return picked;
  const parts = await Promise.all(
    Array.from({ length: source.lanes }, (_, lane) => ask(longest, lane, source.lanes)),
  );
  const [holding, ...rest] = parts.filter((part) => part !== null);
  if (rest.length + 1 < source.lanes) return picked;
  for (const part of rest) holding.join(part);
  if (picked) holding.keepOnly(picked);
  return holding;
};

const _pick = async (source: PageSource, needle: string, lastId: number): Promise<PageSet | null> => {
  const pieces = piecesOf(needle);
  if (pieces.length === 0) return null;
  let segments = await source.segments();
  for (let tries = 0; segments && tries < MOST_TRIES; tries++) {
    const picked = await _pickIn(source, pieces, segments, lastId).catch((err) => {
      logger.debug("indexer", "the word lists could not be read for a search in settings", err);
      return null;
    });
    const now = await source.segments();
    if (now?.join() === segments.join()) return picked;
    segments = now;
  }
  return null;
};

const _pagesHolding = async (source: PageSource, needle: string): Promise<number[]> => {
  const lastId = await source.lastId();
  const picked = await _pick(source, needle, lastId);
  const looks = picked ? _onlyPicked(needle, picked) : _everything(needle, lastId);
  const found: number[] = [];
  const lane = async (): Promise<void> => {
    while (found.length < MOST_FOUND) {
      const { value, done } = looks.next();
      if (done) return;
      for (const id of await source.look(value)) found.push(id);
    }
  };
  await Promise.all(Array.from({ length: source.lanes }, lane));
  return found;
};

export class PageScans {
  private _last: Remembered | null = null;

  find(key: string, needle: string, source: PageSource): Promise<Holding> {
    if (this._last?.key === key && Date.now() - this._last.at < REMEMBER_MS) return this._last.found;
    const found = Promise.all([_pagesHolding(source, needle), source.queries(needle)]).then(
      ([pages, queries]) => ({ pages, queries }),
    );
    const entry = { key, at: Date.now(), found };
    this._last = entry;
    found.catch(() => {
      if (this._last === entry) this._last = null;
    });
    return found;
  }

  forget(): void {
    this._last = null;
  }
}
