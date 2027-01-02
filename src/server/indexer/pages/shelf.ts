import { logger } from "../../utils/logger";
import { dictionaryOf, unpackPage, type Dictionary, type SavedPage } from "./pack";

export type MaybePacked = { packed?: Uint8Array | null };

export class DictionaryShelf {
  private readonly _known = new Map<number, Uint8Array>();
  private _isWarned = false;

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

  private _tryUnpack(data: Uint8Array): SavedPage | null {
    try {
      return this.unpack(data);
    } catch (err) {
      if (!this._isWarned) logger.warn("indexer", "a compressed page could not be read, going on without it", err);
      this._isWarned = true;
      return null;
    }
  }

  private _open<Row extends object>(rows: (Row & MaybePacked)[], keepsUnread: boolean): Row[] {
    return rows.flatMap(({ packed, ...row }) => {
      if (!packed) return [row as Row];
      const page = this._tryUnpack(packed);
      if (!page) return keepsUnread ? [row as Row] : [];
      const filled: Record<string, unknown> = { ...row };
      for (const field of Object.keys(row)) if (field in page) filled[field] = page[field as keyof SavedPage];
      return [filled as Row];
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
    return rows.flatMap(({ packed, ...row }) => {
      const page = this._tryUnpack(packed);
      return page ? [{ ...(row as unknown as Row), ...page }] : [];
    });
  }

  openNow<Row extends object>(rows: (Row & MaybePacked)[], keepsUnread = false): Row[] {
    if (this._isMissing(rows)) this._learn(this._load() as Dictionary[]);
    return this._open(rows, keepsUnread);
  }

  unpack(data: Uint8Array): SavedPage {
    return unpackPage(data, this._known.get(dictionaryOf(data)));
  }

  async open<Row extends object>(rows: (Row & MaybePacked)[], keepsUnread = false): Promise<Row[]> {
    await this._bring(rows);
    return this._open(rows, keepsUnread);
  }

  async scan<Row extends { packed: Uint8Array }>(rows: Row[], visit: (row: Row, page: SavedPage) => void): Promise<void> {
    await this._bring(rows);
    for (const row of rows) {
      const page = this._tryUnpack(row.packed);
      if (page) visit(row, page);
    }
  }
}
