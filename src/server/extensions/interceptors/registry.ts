import type { ExtensionMeta, QueryInterceptor } from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import { pluginsDir } from "../../utils/paths";
import {
  initPlugin,
  loadPluginAssets,
  lockinNameSpace,
  lockinSettingsId,
} from "../../utils/extension-support/plugin-assets";
import {
  getSettings,
  isDisabled,
  asString,
} from "../../utils/settings/plugin-settings";
import { isSameExtID } from "../../utils/extension-support/extension-id";
import { isOldOnly } from "../deprecated/old-only";
import { createRegistry } from "../registry-factory";
import { buildExtensionMeta } from "../extension-meta";
import { isPluginManifest } from "../plugin-manifest";
import {
  isExtensionRestartFlagVisible,
} from "../../utils/extension-support/restart-state";

const SETTINGS_PREFIX = "interceptor-";

const isInterceptor = (val: unknown): val is QueryInterceptor =>
  typeof val === "object" &&
  val !== null &&
  "name" in val &&
  typeof (val as QueryInterceptor).name === "string" &&
  "intercept" in val &&
  typeof (val as QueryInterceptor).intercept === "function";

const registry = createRegistry<QueryInterceptor>({
  dirs: () => [{ dir: pluginsDir() }],
  match: (mod) => {
    const i =
      mod.interceptor ??
      (mod.default as Record<string, unknown>)?.interceptor;
    if (!isInterceptor(i)) return null;
    if (isPluginManifest(mod.plugin)) i.pluginManifest = mod.plugin;
    return i;
  },
  onLoad: async (interceptor, { entryPath, folderName }) => {
    const settingsId = interceptor.pluginManifest?.id ?? `${SETTINGS_PREFIX}${folderName}`;
    interceptor.settingsId = settingsId;
    const rawSettings = await getSettings(settingsId);
    const p = parseInt(asString(rawSettings["priority"]) || "0", 10);
    interceptor.priority = isNaN(p) ? 0 : p;
    if (!interceptor.pluginManifest) {
      lockinNameSpace(folderName, `interceptors/${settingsId}`);
    }
    lockinSettingsId(folderName, settingsId);
    if (!(await isDisabled(settingsId))) {
      const template = await loadPluginAssets(
        entryPath,
        folderName,
        settingsId,
      );
      await initPlugin(interceptor, entryPath, settingsId, template, {
        pluginId: folderName,
      });
    }
  },
  debugTag: "interceptors",
});

export const initInterceptors = registry.init;
export const reloadInterceptors = async (bust = true): Promise<void> => {
  await (bust ? registry.reload() : registry.refresh());
};

export const getInterceptors = (): QueryInterceptor[] =>
  registry.items().sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

export const getInterceptorBySettingsId = (id: string): QueryInterceptor | null =>
  registry.items().find((i) => isSameExtID(i.settingsId, id)) ?? null;

export const getInterceptorMeta = async (
  locale?: string,
): Promise<ExtensionMeta[]> => {
  const out: ExtensionMeta[] = [];
  for (const interceptor of registry.items()) {
    if (interceptor.pluginManifest) continue;
    const settingsId = interceptor.settingsId;
    if (!settingsId) continue;
    const schema: SettingField[] = interceptor.settingsSchema ?? [];
    out.push(
      await buildExtensionMeta({
        part: interceptor,
        locale,
        id: settingsId,
        displayName: interceptor.name,
        description: interceptor.description,
        type: "interceptor",
        schema,
        rawSettings: await getSettings(settingsId),
        extra: {
          pluginType: "interceptor",
          source: "plugin",
          isClientExposed: interceptor.isClientExposed,
          /** @deprecated old extension system */
          usesOldSystem: isOldOnly(interceptor),
          needsAppRestart: isExtensionRestartFlagVisible(
            interceptor.needsAppRestart,
          ),
        },
      }),
    );
  }
  return out;
};
