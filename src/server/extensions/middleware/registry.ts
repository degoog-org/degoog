import type { RequestMiddleware, Translate } from "../../types/extension";
import {
  initPlugin,
  loadPluginAssets,
  lockinNameSpace,
  lockinSettingsId,
} from "../../utils/extension-support/plugin-assets";
import { isDisabled } from "../../utils/settings/plugin-settings";
import { loadWords } from "../toolkit/words";
import { pluginsDir } from "../../utils/paths";
import { isLoadingToolkit } from "../folder-loader";
import { everyVersion } from "../deprecated/side";
import { createRegistry } from "../registry-factory";

const isRequestMiddleware = (val: unknown): val is RequestMiddleware => {
  if (typeof val !== "object" || val === null) return false;
  const m = val as Record<string, unknown>;
  return typeof m.name === "string" && typeof m.handle === "function";
};

const registry = createRegistry<RequestMiddleware>({
  dirs: () => [{ dir: pluginsDir() }],
  match: (mod) => {
    const m =
      mod.middleware ?? (mod.default as Record<string, unknown>)?.middleware;
    return isRequestMiddleware(m) ? m : null;
  },
  canonicalIdKind: "middleware",
  onLoad: async (m, { entryPath, folderName, canonicalId }) => {
    const id = canonicalId ?? folderName;
    m.id = id;
    m.settingsId = id;
    if (isLoadingToolkit()) return;
    m.t = await loadWords(entryPath);
    lockinNameSpace(folderName, `middleware/${id}`);
    lockinSettingsId(folderName, id);
    if (!(await isDisabled(id))) {
      const template = await loadPluginAssets(entryPath, folderName, id);
      await initPlugin(m, entryPath, id, template, { pluginId: folderName });
    }
  },
  debugTag: "middleware",
});

export const initMiddlewareRegistry = async (): Promise<void> => {
  await registry.init();
};

export const getMiddleware = (id: string): RequestMiddleware | null =>
  /** @deprecated old extension system */
  everyVersion(() => [registry.items().find((m) => m.id === id)])[0] ?? null;

export const getLoginByCard = (cardId: string): RequestMiddleware | null =>
  registry.items().find((m) => m.login?.cardId() === cardId) ?? null;

export const reloadMiddlewareRegistry = async (bust = true): Promise<void> => {
  await (bust ? registry.reload() : registry.refresh());
};

export const getAllMiddlewareTranslators = (): {
  namespace: string;
  translator: Translate;
}[] =>
  registry
    .items()
    .filter((m) => !!m.t)
    .map((m) => ({ namespace: `middleware/${m.id}`, translator: m.t! }));
