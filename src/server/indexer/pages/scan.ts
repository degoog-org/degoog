const IDS_PER_LOOK = 100_000;
const MOST_FOUND = 250_000;
const REMEMBER_MS = 60_000;

interface Remembered {
  key: string;
  at: number;
  ids: Promise<number[]>;
}

export class PageScans {
  private _last: Remembered | null = null;

  private async _scan(
    lastId: number,
    lanes: number,
    look: (after: number, upTo: number) => Promise<number[]>,
  ): Promise<number[]> {
    const found: number[] = [];
    let next = 0;
    const lane = async (): Promise<void> => {
      while (next < lastId && found.length < MOST_FOUND) {
        const after = next;
        next += IDS_PER_LOOK;
        for (const id of await look(after, after + IDS_PER_LOOK)) found.push(id);
      }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
    return found;
  }

  find(
    key: string,
    lastId: number,
    lanes: number,
    look: (after: number, upTo: number) => Promise<number[]>,
  ): Promise<number[]> {
    if (this._last?.key === key && Date.now() - this._last.at < REMEMBER_MS) return this._last.ids;
    const ids = this._scan(lastId, lanes, look);
    const entry = { key, at: Date.now(), ids };
    this._last = entry;
    ids.catch(() => {
      if (this._last === entry) this._last = null;
    });
    return ids;
  }

  forget(): void {
    this._last = null;
  }
}

export interface ScanRequest {
  op: "scan";
  needle: string;
  after: number;
  upTo: number;
}

export const holdsText = (page: { url: string; title: string }, needle: string): boolean =>
  page.url.toLowerCase().includes(needle) || page.title.toLowerCase().includes(needle);
