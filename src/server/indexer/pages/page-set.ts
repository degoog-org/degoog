export class PageSet {
  constructor(readonly bits: Uint8Array) {}

  static upTo(lastId: number): PageSet {
    return new PageSet(new Uint8Array(Math.floor(lastId / 8) + 1));
  }

  add(id: number): void {
    const at = Math.floor(id / 8);
    if (at < this.bits.length) this.bits[at] |= 1 << id % 8;
  }

  join(other: PageSet): void {
    for (let i = 0; i < this.bits.length; i++) this.bits[i] |= other.bits[i];
  }

  keepOnly(other: PageSet): void {
    for (let i = 0; i < this.bits.length; i++) this.bits[i] &= other.bits[i];
  }

  isOver(limit: number): boolean {
    let count = 0;
    for (const byte of this.bits) {
      for (let left = byte; left; left &= left - 1) count++;
      if (count > limit) return true;
    }
    return false;
  }

  *groups(size: number): Generator<number[]> {
    let group: number[] = [];
    for (let at = 0; at < this.bits.length; at++) {
      if (!this.bits[at]) continue;
      for (let bit = 0; bit < 8; bit++) if (this.bits[at] & (1 << bit)) group.push(at * 8 + bit);
      if (group.length < size) continue;
      yield group;
      group = [];
    }
    if (group.length > 0) yield group;
  }
}
