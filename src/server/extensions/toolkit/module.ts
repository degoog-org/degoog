import { realpath } from "fs/promises";
import { basename, extname, relative, resolve } from "path";
import { plugin } from "bun";
import * as COMPONENTS from "../../../shared/ui/toolkit/components";
import { jsx } from "../../../shared/ui/toolkit/part";
import { keepClientPart } from "./client-part";
import { CLIENT_PART } from "./client-script";
import { extension } from "./define";
import { PART_MODULE, TOOLKIT_NAME } from "./name";

const JSX_SOURCE = `/** @jsxImportSource ${TOOLKIT_NAME} */ `;

const JSX_RUNTIME = {
  jsx,
  jsxs: jsx,
  jsxDEV: jsx,
  Fragment: COMPONENTS.Fragment,
};

export const TOOLKIT = { ...COMPONENTS, extension };

export const MODULES: Record<string, Record<string, unknown>> = {
  [TOOLKIT_NAME]: TOOLKIT,
  [`${TOOLKIT_NAME}/jsx-runtime`]: JSX_RUNTIME,
  [`${TOOLKIT_NAME}/jsx-dev-runtime`]: JSX_RUNTIME,
  [PART_MODULE]: { keepClientPart },
};

let _isOffered = false;
const _opened = new Set<string>();

function _offerModules(): void {
  if (_isOffered) return;
  _isOffered = true;
  plugin({
    name: TOOLKIT_NAME,
    setup(build) {
      for (const [name, exports] of Object.entries(MODULES)) {
        build.module(name, () => ({ exports, loader: "object" }));
      }
    },
  });
}

const _escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const _jsxIn = (folders: string[]): RegExp =>
  new RegExp(`^(?:${folders.map(_escape).join("|")})[\\\\/].*\\.[jt]sx$`);

const _keepPart = (path: string, dir: string, root: string): string => {
  const name = relative(root, path)
    .replace(/\\/g, "/")
    .replace(/\.[jt]sx$/, ".js");
  const place = JSON.stringify({ folder: basename(dir), dir, name });
  return `
import * as degoogPart from ${JSON.stringify(path)};
import { keepClientPart as keepDegoogPart } from "${PART_MODULE}";
keepDegoogPart(degoogPart, ${place});`;
};

export async function openToolkitFolder(dir: string): Promise<void> {
  const folder = resolve(dir);
  const folders = [folder, await realpath(folder)];
  if (_opened.has(folder)) return;
  _opened.add(folder);
  _offerModules();
  plugin({
    name: `${TOOLKIT_NAME}:${folder}`,
    setup(build) {
      build.onLoad({ filter: _jsxIn(folders) }, async ({ path }) => {
        const root = folders.find((each) => path.startsWith(each)) ?? folder;
        const keeps = CLIENT_PART.test(path)
          ? _keepPart(path, folder, root)
          : "";
        return {
          contents: JSX_SOURCE + (await Bun.file(path).text()) + keeps,
          loader: extname(path) === ".tsx" ? "tsx" : "jsx",
        };
      });
    },
  });
}
