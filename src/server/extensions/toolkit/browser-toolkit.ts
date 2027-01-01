import { join, resolve } from "path";
import { scriptVersion } from "../../utils/net/asset-version";

export const TOOLKIT_SCRIPT = "degoog.js";

const SOURCE = join(
  resolve(import.meta.dir, "../../.."),
  "client/toolkit/degoog.ts",
);

export interface BrowserToolkit {
  code: string;
  version: string;
}

let _toolkit: Promise<BrowserToolkit> | undefined;

const _build = async (): Promise<BrowserToolkit> => {
  const { outputs } = await Bun.build({
    entrypoints: [SOURCE],
    target: "browser",
    format: "esm",
    env: "disable",
    minify: true,
  });
  const code = await outputs[0].text();
  return { code, version: scriptVersion(TOOLKIT_SCRIPT, code) };
};

export const toolkitScript = (): Promise<BrowserToolkit> =>
  (_toolkit ??= _build().catch((err: unknown) => {
    _toolkit = undefined;
    throw err;
  }));
