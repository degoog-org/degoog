import { join } from "path";
import { logger } from "../../utils/logger";
import { pluginsDir } from "../../utils/paths";
import { oldEntry } from "../deprecated/files";
import { toolkitEntry } from "../entry-files";

const SCRIPT = /\.m?js$/;
const CLIENT_SCRIPT = /\.client\.m?js$/;

const _told = new Set<string>();

function _tellOnce(folder: string, name: string): void {
  const path = `${folder}/${name}`;
  if (_told.has(path)) return;
  _told.add(path);
  const clientName = name.replace(SCRIPT, ".client$&");
  logger.warn(
    "extensions",
    `${path} stays on the server. If the browser needs it, rename it to ${clientName}`,
  );
}

export const isServerScript = async (
  folder: string,
  name: string,
): Promise<boolean> => {
  if (!SCRIPT.test(name) || CLIENT_SCRIPT.test(name)) return false;
  const dir = join(pluginsDir(), folder);
  if (!(await toolkitEntry(dir))) return false;
  /** @deprecated old extension system */
  if (await oldEntry(dir)) return false;
  _tellOnce(folder, name);
  return true;
};
