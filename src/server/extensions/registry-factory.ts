/**
 * @fccview here!
 * Sorry for the comment spam, it's a CORE piece of functionality and should be well documented.
 * If developers decide to create new registries and make pull requests I'd rather them know exactly how to semantically do it.
 */

import { registerDocsDir } from "../utils/extension-support/extension-docs";
import { logger } from "../utils/logger";
import { createMutex } from "../utils/cache/mutex";
import { makeExtID, dedupeExtID, type ExtensionKind } from "../utils/extension-support/extension-id";
import { keepOldOnly } from "./deprecated/old-only";
import { keepSide, onThisPage } from "./deprecated/side";
import {
  loadFolders,
  whileLoading,
  type LoadedExtension,
} from "./folder-loader";

export type RegistrySource = "plugin" | "builtin";

let _pluginReloadGeneration = 0;

export const bumpPluginRegistryReload = (): number => ++_pluginReloadGeneration;

export const getPluginRegistryReloadGeneration = (): number =>
  _pluginReloadGeneration;

/**
 * A directory to scan for extensions.
 *
 * @example
 * { dir: pluginsDir() }
 * { dir: builtinsDir, source: "builtin" }
 */
interface RegistryDir {
  dir: string;
  source?: RegistrySource;
}

/**
 * Metadata passed to `onLoad` after an extension is successfully extracted and validated.
 */
interface RegistryLoadMeta {
  /** Absolute path to the extension's folder (or file for flat-file extensions). */
  entryPath: string;
  /** Folder or base filename, used as the extension's natural ID. */
  folderName: string;
  source: RegistrySource;
  canonicalId?: string;
}

/**
 * Configuration for `createRegistry`.
 *
 * @template T The extension type this registry manages.
 *
 * @example
 * // Minimal registry (no assets, no settings)
 * createRegistry<RequestMiddleware>({
 *   dirs: () => [{ dir: pluginsDir(), source: "plugin" }],
 *   match: (mod) => {
 *     const m = mod.middleware ?? (mod.default as Record<string, unknown>)?.middleware;
 *     return isRequestMiddleware(m) ? m : null;
 *   },
 *   debugTag: "middleware",
 * });
 *
 * @example
 * // Registry with asset loading in onLoad
 * createRegistry<SlotPlugin>({
 *   dirs: () => [{ dir: pluginsDir(), source: "plugin" }],
 *   match: (mod) => {
 *     const s = mod.slot ?? mod.slotPlugin ?? (mod.default as Record<string, unknown>)?.slot;
 *     return isSlotPlugin(s) ? s : null;
 *   },
 *   onLoad: async (slot, { entryPath, folderName, source }) => {
 *     const settingsId = slot.settingsId ?? `slot-${slot.id}`;
 *     lockinSettingsId(folderName, settingsId);
 *     if (!(await isDisabled(settingsId))) {
 *       const template = await loadPluginAssets(entryPath, folderName, settingsId, source);
 *       await initPlugin(slot, entryPath, settingsId, template, { pluginId: folderName });
 *     }
 *   },
 *   debugTag: "slots",
 * });
 */
interface RegistryOptions<T> {
  /**
   * One or more directories to scan. Can be a static array or a function
   * evaluated on each `init()` call (use a function when the path depends
   * on env vars that may not be set at module load time).
   */
  dirs: RegistryDir[] | (() => RegistryDir[]);
  /**
   * Extract and validate an extension from a loaded module's exports.
   * Return the typed value if the module contains a valid extension, or `null` to skip it.
   *
   * @example
   * match: (mod) => {
   *   const val = mod.default ?? mod.command;
   *   return isMyExtension(val) ? val : null;
   * }
   */
  match(mod: Record<string, unknown>): T | null;
  /**
   * Optional hook called after a valid item is extracted, before it is
   * added to the registry. Use this for settings init, asset loading,
   * or mutating the entry (e.g. assigning its `id`).
   *
   * Return `false` to intentionally skip adding this item (e.g. a plugin
   * trying to shadow a built-in). Returning `void`/`undefined` adds it as
   * normal, so existing hooks keep working unchanged. Throwing still means
   * "init failed", which is logged and also skips the item.
   */
  onLoad?(item: T, meta: RegistryLoadMeta): Promise<void | false>;
  reset?(): void;
  canonicalIdKind?: ExtensionKind;
  /**
   * When `true`, plain `.js/.ts/.mjs/.cjs` files in the directory are
   * loaded in addition to `index.*` files inside subdirectories.
   * Used by the engines and transports registries.
   */
  allowFlatFiles?: boolean;
  /** Label used in debug log messages. */
  debugTag: string;
}

interface Matched<T> {
  extension: LoadedExtension;
  extracted: T;
  meta: RegistryLoadMeta;
  docsDir: string | null;
}

function _rememberDocs(
  item: unknown,
  meta: RegistryLoadMeta,
  docsDir: string | null,
): void {
  if (!docsDir) return;
  const named = item as { id?: unknown; name?: unknown };
  const ids = [named.id, named.name, meta.canonicalId].filter(
    (v): v is string => typeof v === "string" && v.trim().length > 0,
  );
  for (const id of new Set(ids)) registerDocsDir(id, docsDir);
}

/**
 * Creates a typed extension registry backed by a shared file-discovery loop.
 *
 * Each call to `init()` scans the configured directories, imports every valid
 * extension module it finds, runs `match` on the exports, calls the optional
 * `onLoad` hook, then stores the result. `reload()` is an alias for `init()`.
 *
 * @template T The extension type this registry manages.
 *
 * @example
 * // Creating a new registry for a hypothetical "widget" extension type:
 *
 * interface Widget { id: string; render(): string; }
 *
 * function isWidget(val: unknown): val is Widget {
 *   return typeof val === "object" && val !== null
 *     && typeof (val as Widget).id === "string"
 *     && typeof (val as Widget).render === "function";
 * }
 *
 * const registry = createRegistry<Widget>({
 *   dirs: () => [{ dir: pluginsDir(), source: "plugin" }],
 *   match: (mod) => {
 *     const w = mod.widget ?? (mod.default as Record<string, unknown>)?.widget;
 *     return isWidget(w) ? w : null;
 *   },
 *   debugTag: "widgets",
 * });
 *
 * export const initWidgets = registry.init;
 * export const getWidgets = registry.items;
 */
export function createRegistry<T extends object>(
  opts: RegistryOptions<T>,
): {
  items: () => T[];
  init: () => Promise<void>;
  reload: () => Promise<void>;
  refresh: () => Promise<void>;
} {
  let _items: T[] = [];
  const _loadMutex = createMutex();

  const _extract = ({ mod, base }: LoadedExtension): T | null => {
    try {
      return opts.match(mod);
    } catch (err) {
      logger.debug(opts.debugTag, `Failed to import: ${base}`, err);
      return null;
    }
  };

  function _add(
    into: T[],
    { extension, extracted, meta, docsDir }: Matched<T>,
  ): void {
    _rememberDocs(extracted, meta, docsDir);
    /** @deprecated old extension system */
    keepSide(extracted, extension.side);
    /** @deprecated old extension system */
    keepOldOnly(extracted, extension.oldOnly);
    into.push(extracted);
  }

  async function loadFromDir(
    registryDir: RegistryDir,
    bust: boolean,
    into: T[],
    canonicalIds: Set<string>,
  ): Promise<void> {
    const loaded = await loadFolders(registryDir.dir, {
      debugTag: opts.debugTag,
      allowFlatFiles: opts.allowFlatFiles,
      evict: bust && registryDir.source !== "builtin",
    });

    // canonical ID assignment must be sequential to keep dedup deterministic
    const idOf = new Map<string, string>();
    const toInit: Matched<T>[] = [];
    for (const extension of loaded) {
      const extracted = _extract(extension);
      if (extracted == null) continue;
      const { base, entryPath, fullPath, scope } = extension;
      const canonicalId = opts.canonicalIdKind
        ? (idOf.get(scope) ??
          dedupeExtID(
            makeExtID(base, opts.canonicalIdKind),
            canonicalIds,
            fullPath,
          ))
        : undefined;
      if (canonicalId) {
        idOf.set(scope, canonicalId);
        canonicalIds.add(canonicalId);
      }
      toInit.push({
        extension,
        extracted,
        meta: {
          entryPath,
          folderName: base,
          source: registryDir.source ?? "plugin",
          canonicalId,
        },
        docsDir: scope === entryPath ? entryPath : null,
      });
    }

    if (!opts.onLoad) {
      for (const item of toInit) _add(into, item);
      return;
    }

    const results = await Promise.allSettled(
      toInit.map(({ extension, extracted, meta }) =>
        whileLoading(extension, () => opts.onLoad!(extracted, meta)),
      ),
    );

    for (let i = 0; i < toInit.length; i++) {
      const result = results[i];
      if (result.status === "fulfilled") {
        if (result.value === false) {
          logger.debug(
            opts.debugTag,
            `Skipped (onLoad opted out): ${toInit[i].meta.folderName}`,
          );
          continue;
        }
        _add(into, toInit[i]);
      } else {
        logger.warn(
          opts.debugTag,
          `Failed to init: ${toInit[i].meta.folderName}`,
          result.reason,
        );
      }
    }
  }

  async function _load(bust: boolean): Promise<void> {
    opts.reset?.();
    const next: T[] = [];
    const canonicalIds = new Set<string>();
    const dirs = typeof opts.dirs === "function" ? opts.dirs() : opts.dirs;
    for (const d of dirs) {
      await loadFromDir(d, bust, next, canonicalIds);
    }
    _items = next;
  }

  const init = (bust = false): Promise<void> => _loadMutex(() => _load(bust));

  return {
    items: () =>
      /** @deprecated old extension system */
      onThisPage(_items),
    init,
    reload: () => init(true),
    refresh: () => init(false),
  };
}
