import { readFile, mkdir, readdir, rm, stat } from "fs/promises";
import { join } from "path";
import { ExtensionStoreType } from "../../types/extension";
import type {
  InstalledItem,
  RepoPackageItem,
  RepoPackageJson,
  ReposData,
} from "../../types/store";
import {
  getStoreDir,
  readReposData,
  writeReposData,
  getRepoByUrl,
} from "./persistence";
import { normalizeRepoUrl } from "../../../shared/utils/url";
import { _addRepo } from "./repo-ops";
import { STORE_TYPE_SPECS } from "./store-types";
import type { StoreStreamPhase } from "../../../shared/streams/store-stream";
import { runStoreExclusive } from "./store-lock";
import { resolveChild } from "../../utils/paths";
import { logger } from "../../utils/logger";
import { markRestartPending } from "../../utils/extension-support/restart-state";
import { stageItemDir, resolveStoreItemDir } from "./item-files";
import { folderNameForItem } from "../../utils/extension-support/extension-id";
import {
  getDestDir,
  canonicalInstalledFolder,
  getEntriesForType,
  reloadAfterAction,
  parseDependencyUrl,
} from "./item-specs";
import {
  clearNeedsAppRestart,
  readNeedsAppRestart,
} from "./item-metadata";
import { listRepoItems } from "./item-catalog";
import { purgeItemSettings } from "./item-purge";

const _installingSet = new Set<string>();

export interface DependencyReport {
  added: string[];
  missing: string[];
}

const _emptyReport = (): DependencyReport => ({ added: [], missing: [] });

const _nonEmpty = ({ added, missing }: DependencyReport): Partial<DependencyReport> => ({
  ...(added.length ? { added } : {}),
  ...(missing.length ? { missing } : {}),
});

const installDependencies = async (
  dependencies: string[],
  report: DependencyReport,
): Promise<string[]> => {
  const met: string[] = [];
  for (const depUrl of dependencies) {
    const parsed = parseDependencyUrl(depUrl);
    if (!parsed) {
      logger.warn("store:item", `unreadable dependency ${depUrl}`);
      report.missing.push(depUrl);
      continue;
    }
    const normalizedPath = parsed.itemPath.replace(/\/$/, "");
    const depKey = `${normalizeRepoUrl(parsed.repoUrl)}::${parsed.type}::${normalizedPath}`;
    const data = await readReposData();
    const isPresent =
      _installingSet.has(depKey) ||
      data.installed.some(
        (i) =>
          normalizeRepoUrl(i.repoUrl) === normalizeRepoUrl(parsed.repoUrl) &&
          i.type === parsed.type &&
          i.itemPath === normalizedPath,
      );
    if (isPresent) {
      met.push(depUrl);
      continue;
    }
    try {
      if (!getRepoByUrl(data, parsed.repoUrl)) await _addRepo(parsed.repoUrl);
      const name = await _installItem(parsed.repoUrl, parsed.itemPath, parsed.type, report);
      if (name) report.added.push(name);
      met.push(depUrl);
    } catch (err) {
      logger.warn("store:item", `install failed for ${parsed.itemPath}`, err);
      report.missing.push(normalizedPath);
    }
  }
  return met;
};

const _loadSourceItem = async (
  repoLocalPath: string,
  normalizedPath: string,
  type: ExtensionStoreType,
): Promise<{ srcDir: string; manifest: RepoPackageItem | undefined }> => {
  const repoDir = join(getStoreDir(), repoLocalPath);
  const srcDir = await resolveStoreItemDir(repoDir, normalizedPath);
  const pkg = JSON.parse(
    await readFile(join(repoDir, "package.json"), "utf-8"),
  ) as RepoPackageJson;
  const manifest = getEntriesForType(pkg, type)?.find(
    (e) => e.path.replace(/\/$/, "") === normalizedPath,
  );
  return { srcDir, manifest };
};

const _findInstalled = (
  data: ReposData,
  repoUrl: string,
  type: ExtensionStoreType,
  normalizedPath: string,
): InstalledItem => {
  const inst = data.installed.find(
    (i) =>
      normalizeRepoUrl(i.repoUrl) === normalizeRepoUrl(repoUrl) &&
      i.type === type &&
      i.itemPath === normalizedPath,
  );
  if (!inst) throw new Error("Item is not installed.");
  return inst;
};

const _noteRestart = async (destDir: string, reason: string): Promise<void> => {
  clearNeedsAppRestart(destDir);
  if (await readNeedsAppRestart(destDir)) markRestartPending(reason);
};

export const installItem = (
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
): Promise<Partial<DependencyReport>> =>
  runStoreExclusive(async () => {
    const report = _emptyReport();
    await _installItem(repoUrl, itemPath, type, report);
    return _nonEmpty(report);
  });

const _installItem = async (
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
  report: DependencyReport,
): Promise<string | null> => {
  const data = await readReposData();
  const repo = getRepoByUrl(data, repoUrl);
  if (!repo) throw new Error("Repository not found.");
  const normalizedPath = itemPath.replace(/\/$/, "");
  const key = `${normalizeRepoUrl(repoUrl)}::${type}::${normalizedPath}`;
  if (_installingSet.has(key)) return null;
  if (
    data.installed.some(
      (i) => `${normalizeRepoUrl(i.repoUrl)}::${i.type}::${i.itemPath}` === key,
    )
  )
    return null;
  _installingSet.add(key);
  try {
    const { srcDir, manifest } = await _loadSourceItem(repo.localPath, normalizedPath, type);
    if (!manifest) throw new Error("Item not listed in package.json.");
    const met = await installDependencies(manifest.dependencies ?? [], report);
    const freshData = await readReposData();
    const folderName = canonicalInstalledFolder(
      type,
      folderNameForItem(repo.url, normalizedPath),
    );
    const destBase = getDestDir(type);
    await mkdir(destBase, { recursive: true });
    const destDir = join(destBase, folderName);
    try {
      await stat(destDir);
      throw new Error(
        `A ${type} named "${folderName}" already exists. Remove it first.`,
      );
    } catch (e) {
      if (e instanceof Error && e.message.includes("already exists")) throw e;
    }
    await stageItemDir(srcDir, destBase, folderName);
    freshData.installed.push({
      repoUrl: repo.url,
      type,
      itemPath: normalizedPath,
      installedAs: folderName,
      installedAt: new Date().toISOString(),
      version: manifest.version ?? "0.0.0",
      ...(manifest.minDegoogVersion
        ? { minDegoogVersion: manifest.minDegoogVersion }
        : {}),
      ...(met.length ? { dependencies: met } : {}),
    });
    await writeReposData(freshData);
    await _noteRestart(destDir, `${type} "${manifest.name ?? folderName}" was installed`);
    await reloadAfterAction(type);
    return manifest.name ?? folderName;
  } finally {
    _installingSet.delete(key);
  }
};

export function uninstallItem(
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
): Promise<void> {
  return runStoreExclusive(() => _uninstallItem(repoUrl, itemPath, type));
}

async function _uninstallItem(
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
): Promise<void> {
  const data = await readReposData();
  const normalizedPath = itemPath.replace(/\/$/, "");
  const inst = _findInstalled(data, repoUrl, type, normalizedPath);
  const destDir = join(getDestDir(type), inst.installedAs);
  await rm(destDir, { recursive: true, force: true }).catch(() => {});
  await purgeItemSettings(type, inst.installedAs);
  data.installed = data.installed.filter((i) => i !== inst);
  await writeReposData(data);
  await reloadAfterAction(type);
}

export const updateItem = (
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
): Promise<Partial<DependencyReport>> =>
  runStoreExclusive(async () => _nonEmpty(await _updateItem(repoUrl, itemPath, type)));

const _dependencyKey = (depUrl: string): string => {
  const parsed = parseDependencyUrl(depUrl);
  return parsed
    ? `${normalizeRepoUrl(parsed.repoUrl)}::${parsed.type}::${parsed.itemPath}`
    : depUrl;
};

const _installNewDependencies = async (
  repoUrl: string,
  type: ExtensionStoreType,
  itemPath: string,
  declared: string[],
): Promise<DependencyReport> => {
  const report = _emptyReport();
  const before = _findInstalled(await readReposData(), repoUrl, type, itemPath);
  const recorded = new Set((before.dependencies ?? []).map(_dependencyKey));
  const isRecorded = (url: string): boolean => recorded.has(_dependencyKey(url));
  const fresh = declared.filter((url) => !isRecorded(url));
  const met = await installDependencies(fresh, report);
  const data = await readReposData();
  const inst = _findInstalled(data, repoUrl, type, itemPath);
  const kept = declared.filter((url) => isRecorded(url) || met.includes(url));
  if (kept.length) inst.dependencies = kept;
  else delete inst.dependencies;
  await writeReposData(data);
  return report;
};

const _updateItem = async (
  repoUrl: string,
  itemPath: string,
  type: ExtensionStoreType,
): Promise<DependencyReport> => {
  const data = await readReposData();
  const repo = getRepoByUrl(data, repoUrl);
  if (!repo) throw new Error("Repository not found.");
  const normalizedPath = itemPath.replace(/\/$/, "");
  const inst = _findInstalled(data, repoUrl, type, normalizedPath);
  const { srcDir, manifest } = await _loadSourceItem(repo.localPath, normalizedPath, type);
  const destBase = getDestDir(type);
  const destDir = join(destBase, inst.installedAs);
  const lowerTarget = inst.installedAs.toLowerCase();
  const replaced = (await readdir(destBase).catch(() => [] as string[]))
    .filter((entry) => entry.toLowerCase() === lowerTarget)
    .sort((a, b) => Number(a === inst.installedAs) - Number(b === inst.installedAs));
  await stageItemDir(srcDir, destBase, inst.installedAs, replaced);
  if (manifest?.version) inst.version = manifest.version;
  if (manifest?.minDegoogVersion)
    inst.minDegoogVersion = manifest.minDegoogVersion;
  await writeReposData(data);
  await _noteRestart(destDir, `${type} "${manifest?.name ?? inst.installedAs}" was updated`);
  const report = manifest
    ? await _installNewDependencies(repoUrl, type, normalizedPath, manifest.dependencies ?? [])
    : _emptyReport();
  await reloadAfterAction(type);
  return report;
};

interface UpdateItemProgress {
  repoUrl: string;
  itemPath: string;
  name: string;
  type: ExtensionStoreType;
  i: number;
  total: number;
  phase: StoreStreamPhase;
  error?: string;
}

export async function updateAllItems(
  onProgress?: (p: UpdateItemProgress) => void,
): Promise<{ updated: number; failed: number } & Partial<DependencyReport>> {
  return runStoreExclusive(async () => {
    const items = await listRepoItems();
    const updatable = items.filter((i) => i.updateAvailable);
    const total = updatable.length;
    let updated = 0;
    let failed = 0;
    const totals = _emptyReport();
    for (let idx = 0; idx < total; idx++) {
      const item = updatable[idx];
      const base = {
        repoUrl: item.repoUrl,
        itemPath: item.path,
        name: item.name,
        type: item.type,
        i: idx + 1,
        total,
      };
      onProgress?.({ ...base, phase: "start" });
      try {
        const report = await _updateItem(item.repoUrl, item.path, item.type);
        updated++;
        totals.added.push(...report.added);
        totals.missing.push(...report.missing);
        onProgress?.({ ...base, phase: "ok" });
      } catch (err) {
        failed++;
        const message = err instanceof Error ? err.message : "Update failed";
        logger.warn("store:item", `update-all failed for ${item.name}`, err);
        onProgress?.({ ...base, phase: "failed", error: message });
      }
    }
    return { updated, failed, ..._nonEmpty(totals) };
  });
}

export async function getInstalledItems(): Promise<InstalledItem[]> {
  const data = await readReposData();
  return data.installed;
}

export function deleteUntracked(
  type: ExtensionStoreType,
  folderName: string,
): Promise<void> {
  return runStoreExclusive(() => _deleteUntracked(type, folderName));
}

async function _deleteUntracked(
  type: ExtensionStoreType,
  folderName: string,
): Promise<void> {
  const target = resolveChild(
    STORE_TYPE_SPECS[type].destDir(),
    folderName,
  );
  if (!target) throw new Error("Invalid folder name.");
  await rm(target, { recursive: true, force: true });
  await purgeItemSettings(type, folderName);
  await reloadAfterAction(type);
}
