import { randomBytes, randomInt } from "node:crypto";
import { Duplex } from "node:stream";
import { constants, createBrotliCompress, createGzip, createZstdCompress } from "node:zlib";
import type { Context, MiddlewareHandler } from "hono";
import { accepts } from "hono/accepts";
import {
  DEFAULT_RESULT_COMPRESSION,
  isResultCompression,
  ResultCompression,
} from "../../../shared/result-compression";
import { getInstanceSettings } from "../settings/server-settings";

const BROTLI_QUALITY = 3;
const BROTLI_WINDOW_BITS = 21;
const ZSTD_LEVEL = 6;
const MOST_PADDING_BYTES = 96;
const MOST_JSON_PADDING = 384;
const JSON_BLANKS = Buffer.from(" \t\n\r");
const OWN_PAGE_SITES = ["same-origin", "none"];

const PACKERS = {
  br: () =>
    createBrotliCompress({
      flush: constants.BROTLI_OPERATION_FLUSH,
      params: {
        [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
        [constants.BROTLI_PARAM_LGWIN]: BROTLI_WINDOW_BITS,
      },
    }),
  zstd: () =>
    createZstdCompress({
      flush: constants.ZSTD_e_flush,
      params: { [constants.ZSTD_c_compressionLevel]: ZSTD_LEVEL },
    }),
  gzip: () => createGzip({ flush: constants.Z_SYNC_FLUSH }),
};

type Encoding = keyof typeof PACKERS;

const ENCODINGS: Record<ResultCompression, readonly Encoding[]> = {
  [ResultCompression.Brotli]: ["br", "gzip"],
  [ResultCompression.Zstd]: ["zstd", "br", "gzip"],
  [ResultCompression.Gzip]: ["gzip"],
  [ResultCompression.Off]: [],
};

const _wantedEncodings = async (): Promise<readonly Encoding[]> => {
  const { resultCompression } = await getInstanceSettings();
  return ENCODINGS[isResultCompression(resultCompression) ? resultCompression : DEFAULT_RESULT_COMPRESSION];
};

const _isOtherSite = (c: Context): boolean => {
  const site = c.req.header("sec-fetch-site");
  return site !== undefined && !OWN_PAGE_SITES.includes(site);
};

const _encoding = async (c: Context): Promise<Encoding | undefined> =>
  _isOtherSite(c)
    ? undefined
    : (await _wantedEncodings()).find(
        (name) => accepts(c, { header: "Accept-Encoding", supports: [name], default: "" }) === name,
      );

const _eventPadding = (): Buffer =>
  Buffer.from(`: ${randomBytes(MOST_PADDING_BYTES).toString("base64url").slice(0, randomInt(MOST_PADDING_BYTES + 1))}\n\n`);

const _jsonPadding = (): Buffer =>
  Buffer.from(randomBytes(randomInt(MOST_JSON_PADDING + 1)).map((byte) => JSON_BLANKS[byte % JSON_BLANKS.length]));

const _padEvents = async (res: Response): Promise<ReadableStream<Uint8Array>> =>
  res.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (event, controller) => controller.enqueue(Buffer.concat([event, _eventPadding()])),
    }),
  );

const _padJson = async (res: Response): Promise<ReadableStream<Uint8Array>> =>
  new Response(Buffer.concat([await res.bytes(), _jsonPadding()])).body!;

const _compress = (pad: (res: Response) => Promise<ReadableStream<Uint8Array>>): MiddlewareHandler =>
  async (c, next) => {
    await next();
    if (!c.res.ok || !c.res.body) return;
    const encoding = await _encoding(c);
    if (!encoding) return;
    const packer = Duplex.toWeb(PACKERS[encoding]()) as unknown as TransformStream<Uint8Array, Uint8Array>;
    c.res = new Response((await pad(c.res)).pipeThrough(packer), c.res);
    c.res.headers.delete("Content-Length");
    c.res.headers.set("Content-Encoding", encoding);
    c.res.headers.append("Vary", "Accept-Encoding");
  };

export const compressEvents = _compress(_padEvents);

export const compressJson = _compress(_padJson);
