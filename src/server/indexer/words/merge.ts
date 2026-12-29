import { BlockWriter, ByteWriter, OWN_ROW_BYTES, packList, sortKey } from "./codec";
import { EVERY_PAGE } from "./page-words";
import { COMMON_SHARE } from "./search";
import type { MergedSegment, MergeSource, SegmentSink } from "./types";

export const STORED_PER_WORD = 20_000;
const MOST_COMMON = 5_000;
const DECODER = new TextDecoder();
const PAGE_SPACE = 2 ** 40;

const _isLess = (a: MergeSource, b: MergeSource): boolean => Buffer.compare(a.word, b.word) < 0;

class SourceHeap {
  private readonly _items: MergeSource[] = [];

  get top(): MergeSource | undefined {
    return this._items[0];
  }

  push(source: MergeSource): void {
    let i = this._items.push(source) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (!_isLess(source, this._items[up])) break;
      this._items[i] = this._items[up];
      i = up;
    }
    this._items[i] = source;
  }

  pop(): MergeSource {
    const top = this._items[0];
    const last = this._items.pop()!;
    if (this._items.length === 0) return top;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= this._items.length) break;
      if (child + 1 < this._items.length && _isLess(this._items[child + 1], this._items[child])) child++;
      if (!_isLess(this._items[child], last)) break;
      this._items[i] = this._items[child];
      i = child;
    }
    this._items[i] = last;
    return top;
  }
}

class BestEntries {
  readonly keys = new Float64Array(STORED_PER_WORD * 3);
  count = 0;
  repeats = 0;

  constructor(private readonly _mayRepeat: boolean) {}

  add = (page: number, score: number): void => {
    if (this.count === this.keys.length) this.repeats += this.settle(this._mayRepeat);
    this.keys[this.count++] = sortKey(page, score);
  };

  settle(mayRepeat: boolean): number {
    this.keys.subarray(0, this.count).sort();
    const repeats = mayRepeat ? this._dropRepeats() : 0;
    this.count = Math.min(this.count, STORED_PER_WORD);
    return repeats;
  }

  private _dropRepeats(): number {
    const seen = new Set<number>();
    let kept = 0;
    for (let i = 0; i < this.count; i++) {
      const page = this.keys[i] % PAGE_SPACE;
      if (seen.has(page)) continue;
      seen.add(page);
      this.keys[kept++] = this.keys[i];
    }
    const dropped = this.count - kept;
    this.count = kept;
    return dropped;
  }
}

export interface MergeOptions {
  id: number;
  blockBytes: number;
  mayRepeat: boolean;
  breathe: () => Promise<void> | null;
}

export const mergeSources = async (
  sources: MergeSource[],
  sink: SegmentSink,
  { id, blockBytes, mayRepeat, breathe }: MergeOptions,
): Promise<MergedSegment> => {
  const heap = new SourceHeap();
  for (const source of sources) if (await source.advance()) heap.push(source);

  const best = new BestEntries(mayRepeat);
  const list = new ByteWriter(1 << 16);
  const blocks = new BlockWriter(blockBytes, (first, data) => sink.block(first, data));
  const common: [string, number][] = [];
  let pages = 0;

  while (heap.top) {
    const word = heap.top.word;
    let docs = 0;
    best.count = 0;
    best.repeats = 0;
    while (heap.top && Buffer.compare(heap.top.word, word) === 0) {
      const source = heap.pop();
      docs += source.docs;
      source.entries(best.add);
      const more = source.advance();
      if (typeof more === "boolean" ? more : await more) heap.push(source);
    }
    docs -= best.repeats + best.settle(mayRepeat);
    const text = DECODER.decode(word);
    if (text === EVERY_PAGE) pages = docs;
    else if (docs >= COMMON_SHARE * pages) common.push([text, docs]);
    if (common.length > MOST_COMMON * 2) {
      common.sort((a, b) => b[1] - a[1]);
      common.length = MOST_COMMON;
    }
    list.reset();
    packList(best.keys, best.count, list);
    if (list.size > OWN_ROW_BYTES) await sink.own(text, docs, list.take());
    else await blocks.add(word, docs, list.view());
    const pause = breathe();
    if (pause) await pause;
  }
  await blocks.flush();
  common.sort((a, b) => b[1] - a[1]);
  return { id, pages, common: common.slice(0, MOST_COMMON) };
};
