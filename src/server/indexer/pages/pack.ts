import { deflateRawSync, inflateRawSync } from "zlib";
import type { UrlRow } from "../types/adapter";

export interface SavedPage extends UrlRow {
  url_norm: string;
}

export interface Dictionary {
  id: number;
  bytes: Uint8Array;
}

const NO_DICTIONARY = 0;
const ID_BYTES = 4;
const MOST_IDS = 0xffffffff;
const LEVEL = 6;
const MOST_DICTIONARY_BYTES = 32_768;
const FULL_DICTIONARY_BYTES = 24_576;
const LEAST_GROWTH_BYTES = 1_024;
const DECODER = new TextDecoder();

type Fields = [
  string,
  string | null,
  string,
  string,
  string | null,
  string | null,
  number | null,
  string | null,
  string,
  string | null,
];

const _write = (page: SavedPage): Buffer => {
  const fields: Fields = [
    page.url,
    page.url_norm === page.url ? null : page.url_norm,
    page.title,
    page.snippet,
    page.thumbnail,
    page.image_url,
    page.is_gif,
    page.duration,
    page.source_engine,
    page.extras_json,
  ];
  return Buffer.from(JSON.stringify(fields));
};

export const urlKey = (urlNorm: string): string =>
  new Bun.CryptoHasher("md5").update(urlNorm).digest("hex");

const _join = (start: Uint8Array, sample: SavedPage[]): Buffer => {
  const parts: Uint8Array[] = [start];
  let size = start.length;
  for (const page of sample) {
    const part = _write(page);
    if (size + part.length > MOST_DICTIONARY_BYTES) break;
    parts.push(part);
    size += part.length;
  }
  return Buffer.concat(parts);
};

export const makeDictionary = (sample: SavedPage[]): Uint8Array => _join(new Uint8Array(), sample);

export const isFullDictionary = (bytes: Uint8Array | undefined): boolean =>
  (bytes?.length ?? 0) >= FULL_DICTIONARY_BYTES;

export const growDictionary = (bytes: Uint8Array | undefined, sample: SavedPage[]): Uint8Array | null => {
  if (isFullDictionary(bytes)) return null;
  const grown = _join(bytes ?? new Uint8Array(), sample);
  return grown.length - (bytes?.length ?? 0) >= LEAST_GROWTH_BYTES ? grown : null;
};

export const newDictionaryId = (): number => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % MOST_IDS);

const _header = (id: number): Buffer => {
  const header = Buffer.alloc(ID_BYTES);
  header.writeUInt32BE(id);
  return header;
};

export const packPage = (page: SavedPage, dictionary: Dictionary | null): Buffer =>
  Buffer.concat([
    _header(Number(dictionary?.id ?? NO_DICTIONARY)),
    deflateRawSync(_write(page), { level: LEVEL, dictionary: dictionary?.bytes }),
  ]);

export const dictionaryOf = (data: Uint8Array): number =>
  data.length < ID_BYTES ? NO_DICTIONARY : new DataView(data.buffer, data.byteOffset, ID_BYTES).getUint32(0);

export const unpackPage = (data: Uint8Array, dictionary: Uint8Array | undefined): SavedPage => {
  const id = dictionaryOf(data);
  if (id !== NO_DICTIONARY && !dictionary) throw new Error(`page dictionary ${id} is missing`);
  const text = DECODER.decode(
    inflateRawSync(data.subarray(ID_BYTES), { dictionary }),
  );
  const [url, norm, title, snippet, thumbnail, image_url, is_gif, duration, source_engine, extras_json] =
    JSON.parse(text) as Fields;
  return {
    url, url_norm: norm ?? url, title, snippet, thumbnail, image_url, is_gif, duration, source_engine, extras_json,
  };
};
