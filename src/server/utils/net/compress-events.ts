import { Duplex } from "node:stream";
import { constants, createBrotliCompress, createGzip } from "node:zlib";
import type { Context, MiddlewareHandler } from "hono";
import { accepts } from "hono/accepts";

const BROTLI_QUALITY = 3;
const BROTLI_WINDOW_BITS = 19;

const PACKERS = {
  br: () =>
    createBrotliCompress({
      flush: constants.BROTLI_OPERATION_FLUSH,
      params: {
        [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
        [constants.BROTLI_PARAM_LGWIN]: BROTLI_WINDOW_BITS,
      },
    }),
  gzip: () => createGzip({ flush: constants.Z_SYNC_FLUSH }),
};

type Encoding = keyof typeof PACKERS;

const ENCODINGS = Object.keys(PACKERS) as Encoding[];

const _encoding = (c: Context): Encoding | undefined =>
  ENCODINGS.find(
    (name) => accepts(c, { header: "Accept-Encoding", supports: [name], default: "" }) === name,
  );

export const compressEvents: MiddlewareHandler = async (c, next) => {
  await next();
  const encoding = _encoding(c);
  if (!encoding || !c.res.ok || !c.res.body) return;
  const packer = Duplex.toWeb(PACKERS[encoding]()) as unknown as TransformStream<Uint8Array, Uint8Array>;
  c.res = new Response(c.res.body.pipeThrough(packer), c.res);
  c.res.headers.set("Content-Encoding", encoding);
  c.res.headers.append("Vary", "Accept-Encoding");
};
