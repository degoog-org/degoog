import type { Stats } from "fs";
import {
  readFile,
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  lstat,
  copyFile,
  readlink,
  symlink,
} from "fs/promises";
import { join, dirname } from "path";
import { randomUUID } from "crypto";
import type { AuthorJson } from "../../types/store";
import {
  resolveChild,
  resolveRealChild,
  UPLOADS_SUBDIR,
} from "../../utils/paths";
import { logger } from "../../utils/logger";

export async function readAuthorJson(dir: string): Promise<AuthorJson | null> {
  try {
    const raw = await readFile(join(dir, "author.json"), "utf-8");
    const parsed = JSON.parse(raw) as AuthorJson;
    return parsed?.name ? parsed : null;
  } catch {
    return null;
  }
}

export const isScreenshotFile = (file: string): boolean =>
  /\.(png|jpg|jpeg|gif|webp)$/i.test(file);

export async function listScreenshots(dir: string): Promise<string[]> {
  const screenshotsDir = join(dir, "screenshots");
  try {
    const files = await readdir(screenshotsDir);
    return files.filter(isScreenshotFile).sort();
  } catch {
    return [];
  }
}

async function copyItemDir(
  srcDir: string,
  destDir: string,
  exclude: string[],
): Promise<void> {
  if ((await lstat(srcDir)).isSymbolicLink())
    throw new Error("Symlinked store items are not supported.");
  await mkdir(destDir, { recursive: true });
  const entries = await readdir(srcDir, { withFileTypes: true });
  for (const e of entries) {
    if (exclude.some((x) => e.name === x || e.name.startsWith(x + "/")))
      continue;
    const src = join(srcDir, e.name);
    const dest = join(destDir, e.name);
    if (e.isSymbolicLink())
      throw new Error("Symlinked store entries are not supported.");
    if (e.isDirectory()) {
      await copyItemDir(src, dest, []);
    } else if (e.isFile()) {
      await mkdir(dirname(dest), { recursive: true });
      await Bun.write(dest, await Bun.file(src).arrayBuffer());
    }
  }
}

const STORE_METADATA = ["author.json", "screenshots"];
const REPLACED_DIR = ".replaced";

const _statIfThere = async (path: string): Promise<Stats | null> => {
  try {
    return await lstat(path);
  } catch (err) {
    const { code } = err as NodeJS.ErrnoException;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw err;
  }
};

async function carryOver(from: string, to: string): Promise<void> {
  const kept = await _statIfThere(from);
  if (!kept) return;
  const shipped = await _statIfThere(to);
  if (kept.isDirectory()) {
    if (shipped && !shipped.isDirectory()) await rm(to);
    await mkdir(to, { recursive: true });
    for (const name of await readdir(from))
      await carryOver(join(from, name), join(to, name));
    return;
  }
  await rm(to, { recursive: true, force: true });
  if (kept.isSymbolicLink()) await symlink(await readlink(from), to);
  else await copyFile(from, to);
}

async function swapIn(
  staged: string,
  destBase: string,
  folderName: string,
  replaced: string[],
): Promise<void> {
  const park = join(destBase, REPLACED_DIR);
  const parked: { from: string; to: string }[] = [];
  try {
    for (const name of replaced) {
      await mkdir(park, { recursive: true });
      const move = { from: join(destBase, name), to: join(park, randomUUID()) };
      await rename(move.from, move.to);
      parked.push(move);
    }
    await rename(staged, join(destBase, folderName));
  } catch (err) {
    for (const { from, to } of parked.reverse())
      await rename(to, from).catch((restoreErr) =>
        logger.error("store:item", `could not restore ${from}, it is in ${to}`, restoreErr),
      );
    await rmdir(park).catch(() => {});
    throw err;
  }
  for (const { to } of parked)
    await rm(to, { recursive: true, force: true }).catch((err) =>
      logger.warn("store:item", `could not remove the replaced copy ${to}`, err),
    );
  await rmdir(park).catch(() => {});
}

export async function stageItemDir(
  srcDir: string,
  destBase: string,
  folderName: string,
  replaced: string[] = [],
): Promise<void> {
  const staged = join(destBase, `.staging-${process.pid}-${randomUUID()}`);
  try {
    await copyItemDir(srcDir, staged, STORE_METADATA);
    for (const name of replaced)
      await carryOver(
        join(destBase, name, UPLOADS_SUBDIR),
        join(staged, UPLOADS_SUBDIR),
      );
    await swapIn(staged, destBase, folderName, replaced);
  } catch (err) {
    await rm(staged, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function resolveStoreItemDir(
  repoDir: string,
  normalizedPath: string,
): Promise<string> {
  const manifestPath = resolveChild(repoDir, normalizedPath);
  if (!manifestPath) throw new Error("Invalid item path.");
  try {
    if ((await lstat(manifestPath)).isSymbolicLink())
      throw new Error("Invalid item path.");
  } catch (err) {
    if (err instanceof Error && err.message === "Invalid item path.") throw err;
    logger.debug("store:item", `item path not found ${manifestPath}`, err);
    throw new Error("Item path not found in repository.");
  }
  const srcDir = resolveRealChild(repoDir, normalizedPath);
  if (!srcDir) throw new Error("Invalid item path.");
  return srcDir;
}
