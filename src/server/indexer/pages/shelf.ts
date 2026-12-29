import { dictionaryOf, unpackPage, type Dictionary, type SavedPage } from "./pack";

export type MaybePacked = { packed?: Uint8Array | null };

export class DictionaryShelf {
  private readonly _known = new Map<number, Uint8Array>();

  constructor(private readonly _load: () => Promise<Dictionary[]> | Dictionary[]) {}

  private _isMissing(rows: MaybePacked[]): boolean {
    return rows.some(
      ({ packed }) => packed && dictionaryOf(packed) !== 0 && !this._known.has(dictionaryOf(packed)),
    );
  }

  private _learn(dictionaries: Dictionary[]): void {
    for (const { id, bytes } of dictionaries) this._known.set(Number(id), bytes);
  }

  private async _bring(rows: MaybePacked[]): Promise<void> {
    if (this._isMissing(rows)) this._learn(await this._load());
  }

  private _open<Row extends object>(rows: (Row & MaybePacked)[]): Row[] {
    return rows.map(({ packed, ...row }) => {
      if (!packed) return row as Row;
      const page = this.unpack(packed);
      const filled: Record<string, unknown> = { ...row };
      for (const field of Object.keys(row)) if (field in page) filled[field] = page[field as keyof SavedPage];
      return filled as Row;
    });
  }

  async openWhole<Row extends object>(rows: (Row & { packed: Uint8Array })[]): Promise<(Row & SavedPage)[]> {
    await this._bring(rows);
    return this._whole(rows);
  }

  openWholeNow<Row extends object>(rows: (Row & { packed: Uint8Array })[]): (Row & SavedPage)[] {
    if (this._isMissing(rows)) this._learn(this._load() as Dictionary[]);
    return this._whole(rows);
  }

  private _whole<Row extends object>(rows: (Row & { packed: Uint8Array })[]): (Row & SavedPage)[] {
    return rows.map(({ packed, ...row }) => ({ ...(row as unknown as Row), ...this.unpack(packed) }));
  }

  openNow<Row extends object>(rows: (Row & MaybePacked)[]): Row[] {
    if (this._isMissing(rows)) this._learn(this._load() as Dictionary[]);
    return this._open(rows);
  }

  unpack(data: Uint8Array): SavedPage {
    return unpackPage(data, this._known.get(dictionaryOf(data)));
  }

  async open<Row extends object>(rows: (Row & MaybePacked)[]): Promise<Row[]> {
    await this._bring(rows);
    return this._open(rows);
  }

  async scan<Row extends { packed: Uint8Array }>(rows: Row[], visit: (row: Row, page: SavedPage) => void): Promise<void> {
    await this._bring(rows);
    for (const row of rows) visit(row, this.unpack(row.packed));
  }
}
