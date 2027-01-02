import { closeSync, mkdirSync, openSync, readSync, rmSync, writeSync } from "fs";
import { join } from "path";
import { ByteWriter } from "./codec";
import { EVERY_PAGE, packedScore, pageWords, type PageText } from "./page-words";
import type { MergeSource } from "./types";

const ENTRIES_IN_MEMORY = 2_000_000;
const WRITE_AT = 1 << 16;
const READ_SIZE = 1 << 15;
const MOST_COUNT = 255;
const MOST_LENGTH = 65_535;

class RunSource implements MergeSource {
  word = Buffer.alloc(0);
  docs = 0;
  private readonly _fd: number;
  private readonly _buf = Buffer.alloc(READ_SIZE);
  private _have = 0;
  private _at = 0;
  private _open = true;

  constructor(path: string, private readonly _typicalLength: () => number) {
    this._fd = openSync(path, "r");
  }

  private _byte(): number {
    if (this._at === this._have) {
      this._have = readSync(this._fd, this._buf, 0, READ_SIZE, null);
      this._at = 0;
      if (this._have === 0) return -1;
    }
    return this._buf[this._at++];
  }

  private _num(first = this._byte()): number {
    let part = first;
    let value = part & 127;
    let scale = 128;
    while (part >= 128) {
      part = this._byte();
      value += (part & 127) * scale;
      scale *= 128;
    }
    return value;
  }

  advance(): boolean {
    const first = this._byte();
    if (first < 0) {
      this.close();
      return false;
    }
    const word = Buffer.alloc(this._num(first));
    for (let i = 0; i < word.length; i++) word[i] = this._byte();
    this.word = word;
    this.docs = this._num();
    return true;
  }

  entries(visit: (page: number, score: number) => void): void {
    const typical = this._typicalLength();
    let page = 0;
    for (let i = 0; i < this.docs; i++) {
      page += this._num();
      const count = this._byte();
      visit(page, packedScore(count, this._num(), typical));
    }
  }

  close(): void {
    if (!this._open) return;
    this._open = false;
    closeSync(this._fd);
  }
}

export class RunWriter {
  private readonly _ids = new Map<string, number>();
  private readonly _words: string[] = [];
  private readonly _word = new Int32Array(ENTRIES_IN_MEMORY);
  private readonly _page = new Float64Array(ENTRIES_IN_MEMORY);
  private readonly _count = new Uint8Array(ENTRIES_IN_MEMORY);
  private readonly _length = new Uint16Array(ENTRIES_IN_MEMORY);
  private _used = 0;
  private _runs = 0;
  private _pages = 0;
  private _lengths = 0;

  constructor(private readonly _dir: string) {
    rmSync(_dir, { recursive: true, force: true });
    mkdirSync(_dir, { recursive: true });
  }

  get typicalLength(): number {
    return this._pages ? Math.max(1, this._lengths / this._pages) : 1;
  }

  private _put(word: string, page: number, count: number, length: number): void {
    let id = this._ids.get(word);
    if (id === undefined) {
      id = this._words.push(word) - 1;
      this._ids.set(word, id);
    }
    this._word[this._used] = id;
    this._page[this._used] = page;
    this._count[this._used] = Math.min(MOST_COUNT, count);
    this._length[this._used++] = Math.min(MOST_LENGTH, length);
  }

  add(page: PageText): void {
    const { counts, length } = pageWords(page);
    if (this._used + counts.size + 1 > ENTRIES_IN_MEMORY) this._flush();
    this._pages++;
    this._lengths += length;
    this._put(EVERY_PAGE, page.id, 1, length);
    for (const [word, count] of counts) this._put(word, page.id, count, length);
  }

  private _flush(): void {
    if (this._used === 0) return;
    const total = this._words.length;
    const starts = new Int32Array(total + 1);
    for (let i = 0; i < this._used; i++) starts[this._word[i] + 1]++;
    for (let w = 0; w < total; w++) starts[w + 1] += starts[w];
    const next = starts.slice();
    const order = new Int32Array(this._used);
    for (let i = 0; i < this._used; i++) order[next[this._word[i]]++] = i;
    const keys = this._words.map((w) => Buffer.from(w));
    const sorted = keys.map((_, i) => i).sort((a, b) => Buffer.compare(keys[a], keys[b]));

    const fd = openSync(join(this._dir, String(this._runs++)), "w");
    try {
      const out = new ByteWriter(WRITE_AT * 2);
      for (const w of sorted) {
        out.num(keys[w].length);
        out.raw(keys[w]);
        out.num(starts[w + 1] - starts[w]);
        let last = 0;
        for (let k = starts[w]; k < starts[w + 1]; k++) {
          const i = order[k];
          out.num(this._page[i] - last);
          last = this._page[i];
          out.byte(this._count[i]);
          out.num(this._length[i]);
        }
        if (out.size < WRITE_AT) continue;
        writeSync(fd, out.view());
        out.reset();
      }
      writeSync(fd, out.view());
    } finally {
      closeSync(fd);
    }
    this._ids.clear();
    this._words.length = 0;
    this._used = 0;
  }

  sources(): MergeSource[] {
    this._flush();
    return Array.from(
      { length: this._runs },
      (_, i) => new RunSource(join(this._dir, String(i)), () => this.typicalLength),
    );
  }

  remove(): void {
    rmSync(this._dir, { recursive: true, force: true });
  }
}
