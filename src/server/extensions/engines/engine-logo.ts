import { existsSync, statSync } from "fs";
import { join } from "path";
import { getBasePath } from "../../utils/net/base-url";
import { logger } from "../../utils/logger";

const NS = "engine-logo";

export const ENGINE_LOGO_TYPES: Readonly<Record<string, string>> = Object.freeze({
  "logo.svg": "image/svg+xml",
  "logo.png": "image/png",
  "logo.webp": "image/webp",
  "logo.jpg": "image/jpeg",
  "logo.jpeg": "image/jpeg",
  "logo.gif": "image/gif",
});

export const ENGINE_LOGO_MAX_BYTES = 512 * 1024;

export interface EngineLogoFile {
  path: string;
  name: string;
  mime: string;
  mtimeMs: number;
}

const _statFile = (path: string): { size: number; mtimeMs: number } | null => {
  if (!existsSync(path)) return null;
  try {
    const stat = statSync(path);
    return stat.isFile() ? { size: stat.size, mtimeMs: stat.mtimeMs } : null;
  } catch (err) {
    logger.debug(NS, `could not read ${path}`, err);
    return null;
  }
};

// Key order of ENGINE_LOGO_TYPES sets priority; an oversized match does not fall back to the next one.
export const findEngineLogo = (dir: string): EngineLogoFile | null => {
  for (const [name, mime] of Object.entries(ENGINE_LOGO_TYPES)) {
    const path = join(dir, name);
    const stat = _statFile(path);
    if (!stat) continue;
    if (stat.size > ENGINE_LOGO_MAX_BYTES) {
      logger.warn(NS, `ignoring ${name} in ${dir}: larger than ${ENGINE_LOGO_MAX_BYTES} bytes`);
      return null;
    }
    return { path, name, mime, mtimeMs: stat.mtimeMs };
  }
  return null;
};

// The mtime query param busts the browser cache when the logo file changes.
export const engineLogoUrl = (folder: string, logo: EngineLogoFile): string =>
  `${getBasePath()}/engines/${encodeURIComponent(folder)}/logo?v=${Math.trunc(logo.mtimeMs)}`;
