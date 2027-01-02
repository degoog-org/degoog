export const OWN_ROW_BYTES = 1024;

const PAGE_SPACE = 2 ** 40;
const MAX_SCORE = 255;
const DECODER = new TextDecoder();

export class ByteWriter {
  private _buf: Uint8Array;
  private _at = 0;

  constructor(size: number) {
    this._buf = new Uint8Array(size);
  }

  get size(): number {
    return this._at;
  }

  private _room(extra: number): void {
    if (this._at + extra <= this._buf.length) return;
    const next = new Uint8Array(Math.max(this._buf.length * 2, this._at + extra));
    next.set(this._buf.subarray(0, this._at));
    this._buf = next;
  }

  reset(): void {
    this._at = 0;
  }

  byte(value: number): void {
    this._room(1);
    this._buf[this._at++] = value;
  }

  num(value: number): void {
    this._room(8);
    let rest = value;
    while (rest >= 128) {
      this._buf[this._at++] = (rest % 128) | 128;
      rest = Math.floor(rest / 128);
    }
    this._buf[this._at++] = rest;
  }

  raw(bytes: Uint8Array): void {
    this._room(bytes.length);
    this._buf.set(bytes, this._at);
    this._at += bytes.length;
  }

  view(): Uint8Array {
    return this._buf.subarray(0, this._at);
  }

  take(): Uint8Array {
    return this._buf.slice(0, this._at);
  }
}

export class ByteReader {
  at = 0;

  constructor(private readonly _buf: Uint8Array) {}

  get done(): boolean {
    return this.at >= this._buf.length;
  }

  byte(): number {
    return this._buf[this.at++];
  }

  num(): number {
    let value = 0;
    let scale = 1;
    let part = 0;
    do {
      part = this._buf[this.at++];
      value += (part & 127) * scale;
      scale *= 128;
    } while (part >= 128);
    return value;
  }

  raw(size: number): Uint8Array {
    this.at += size;
    return this._buf.subarray(this.at - size, this.at);
  }
}

export const sortKey = (page: number, score: number): number =>
  (MAX_SCORE - score) * PAGE_SPACE + page;

export const packList = (sorted: Float64Array, count: number, out: ByteWriter): void => {
  let i = 0;
  while (i < count) {
    const group = Math.floor(sorted[i] / PAGE_SPACE);
    let end = i + 1;
    while (end < count && Math.floor(sorted[end] / PAGE_SPACE) === group) end++;
    out.byte(MAX_SCORE - group);
    out.num(end - i);
    let last = 0;
    for (; i < end; i++) {
      const page = sorted[i] % PAGE_SPACE;
      out.num(page - last);
      last = page;
    }
  }
};

export const eachEntry = (
  list: Uint8Array,
  limit: number,
  visit: (page: number, score: number) => void,
): number => {
  const reader = new ByteReader(list);
  let seen = 0;
  while (!reader.done && seen < limit) {
    const score = reader.byte();
    const count = reader.num();
    let page = 0;
    for (let i = 0; i < count && seen < limit; i++, seen++) {
      page += reader.num();
      visit(page, score);
    }
  }
  return seen;
};

export interface PackedWord {
  word: string;
  docs: number;
  list: Uint8Array;
}

export const readBlock = (data: Uint8Array): PackedWord[] => {
  const reader = new ByteReader(data);
  const out: PackedWord[] = [];
  let previous = new Uint8Array(0);
  while (!reader.done) {
    const same = reader.num();
    const rest = reader.raw(reader.num());
    const word = new Uint8Array(same + rest.length);
    word.set(previous.subarray(0, same));
    word.set(rest, same);
    previous = word;
    const docs = reader.num();
    out.push({ word: DECODER.decode(word), docs, list: reader.raw(reader.num()) });
  }
  return out;
};

export const eachPageIn = (
  data: Uint8Array,
  fits: (word: string) => boolean,
  visit: (page: number) => void,
): boolean =>
  readBlock(data).every(({ word, docs, list }) => !fits(word) || eachEntry(list, Infinity, visit) >= docs);

export class BlockWriter {
  private readonly _out: ByteWriter;
  private _first: Uint8Array | null = null;
  private _previous = new Uint8Array(0);

  constructor(
    private readonly _target: number,
    private readonly _emit: (first: string, data: Uint8Array) => Promise<void> | void,
  ) {
    this._out = new ByteWriter(_target * 2);
  }

  async add(word: Uint8Array, docs: number, list: Uint8Array): Promise<void> {
    if (this._first && this._out.size + list.length + word.length > this._target) await this.flush();
    let same = 0;
    if (this._first) {
      while (same < this._previous.length && same < word.length && this._previous[same] === word[same]) same++;
    } else {
      this._first = word;
    }
    this._out.num(same);
    this._out.num(word.length - same);
    this._out.raw(word.subarray(same));
    this._out.num(docs);
    this._out.num(list.length);
    this._out.raw(list);
    this._previous = word.slice();
  }

  async flush(): Promise<void> {
    if (!this._first) return;
    const first = DECODER.decode(this._first);
    const data = this._out.take();
    this._out.reset();
    this._first = null;
    await this._emit(first, data);
  }
}
