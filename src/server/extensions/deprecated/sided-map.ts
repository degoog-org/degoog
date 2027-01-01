import { loadingSide, pageSide, type Side } from "./side";

interface Entry<V> {
  side: Side | undefined;
  value: V;
}

/** @deprecated old extension system */
export class SidedMap<V> {
  private _entries = new Map<string, Entry<V>[]>();

  set(key: string, value: V): void {
    const side = loadingSide();
    const others = (this._entries.get(key) ?? []).filter(
      (entry) => side && entry.side && entry.side !== side,
    );
    this._entries.set(key, [...others, { side, value }]);
  }

  get(key: string): V | undefined {
    const side = pageSide();
    return this._entries
      .get(key)
      ?.find((entry) => !entry.side || entry.side === side)?.value;
  }

  delete(key: string): void {
    this._entries.delete(key);
  }

  keys(): string[] {
    return [...this].map(([key]) => key);
  }

  *[Symbol.iterator](): IterableIterator<[string, V]> {
    for (const key of this._entries.keys()) {
      const value = this.get(key);
      if (value !== undefined) yield [key, value];
    }
  }
}
