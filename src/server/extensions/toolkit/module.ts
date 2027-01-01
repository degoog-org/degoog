import { realpath } from "fs/promises";
import { extname, resolve } from "path";
import { plugin } from "bun";
import { Accordion } from "../../../shared/ui/components/layout/accordion";
import { Grid } from "../../../shared/ui/components/layout/grid";
import { List } from "../../../shared/ui/components/layout/list";
import { Badge } from "../../../shared/ui/components/primitives/badge";
import { Button } from "../../../shared/ui/components/primitives/button";
import { Card } from "../../../shared/ui/components/primitives/card";
import { Icon } from "../../../shared/ui/components/primitives/icon";
import { Stat } from "../../../shared/ui/components/primitives/stat";
import { Fragment } from "../../../shared/ui/jsx-runtime";
import { raw } from "../../../shared/ui/tribute/rawdogit";
import { extension } from "./define";
import { TOOLKIT_NAME } from "./name";
import { jsx } from "./nodes";

const JSX_SOURCE = `/** @jsxImportSource ${TOOLKIT_NAME} */ `;

const JSX_RUNTIME = { jsx, jsxs: jsx, jsxDEV: jsx, Fragment };

export const TOOLKIT = {
  extension,
  raw,
  Fragment,
  Accordion,
  Badge,
  Button,
  Card,
  Grid,
  Icon,
  List,
  Stat,
};

export const MODULES: Record<string, Record<string, unknown>> = {
  [TOOLKIT_NAME]: TOOLKIT,
  [`${TOOLKIT_NAME}/jsx-runtime`]: JSX_RUNTIME,
  [`${TOOLKIT_NAME}/jsx-dev-runtime`]: JSX_RUNTIME,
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

const _escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const _jsxIn = (folders: string[]): RegExp =>
  new RegExp(`^(?:${folders.map(_escape).join("|")})[\\\\/].*\\.[jt]sx$`);

export async function openToolkitFolder(dir: string): Promise<void> {
  const folder = resolve(dir);
  const folders = [folder, await realpath(folder)];
  if (_opened.has(folder)) return;
  _opened.add(folder);
  _offerModules();
  plugin({
    name: `${TOOLKIT_NAME}:${folder}`,
    setup(build) {
      build.onLoad({ filter: _jsxIn(folders) }, async ({ path }) => ({
        contents: JSX_SOURCE + (await Bun.file(path).text()),
        loader: extname(path) === ".tsx" ? "tsx" : "jsx",
      }));
    },
  });
}
