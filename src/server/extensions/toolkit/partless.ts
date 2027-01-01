import {
  ExtensionStoreType,
  type ExtensionMeta,
  type PartlessExtension,
} from "../../types/extension";
import { isSameExtID } from "../../utils/extension-support/extension-id";
import {
  initPlugin,
  loadPluginAssets,
  lockinNameSpace,
  lockinSettingsId,
} from "../../utils/extension-support/plugin-assets";
import { isExtensionRestartFlagVisible } from "../../utils/extension-support/restart-state";
import { pluginsDir } from "../../utils/paths";
import { getSettings, isDisabled } from "../../utils/settings/plugin-settings";
import { buildExtensionMeta } from "../extension-meta";
import { createRegistry } from "../registry-factory";

const registry = createRegistry<PartlessExtension>({
  dirs: () => [{ dir: pluginsDir() }],
  match: (mod) => (mod.partless as PartlessExtension | undefined) ?? null,
  onLoad: async (extension, { entryPath, folderName }) => {
    const { settingsId } = extension;
    lockinNameSpace(folderName, `commands/${settingsId}`);
    lockinSettingsId(folderName, settingsId);
    const template = await loadPluginAssets(entryPath, folderName, settingsId);
    if (await isDisabled(settingsId)) return;
    await initPlugin(extension, entryPath, settingsId, template, {
      pluginId: folderName,
    });
  },
  debugTag: "extensions",
});

export const initPartless = registry.init;

export const getPartlessBySettingsId = (id: string): PartlessExtension | null =>
  registry.items().find(({ settingsId }) => isSameExtID(settingsId, id)) ??
  null;

export const getPartlessMeta = (locale?: string): Promise<ExtensionMeta[]> =>
  Promise.all(
    registry.items().map(async (extension) =>
      buildExtensionMeta({
        part: extension,
        locale,
        id: extension.settingsId,
        displayName: extension.name,
        description: extension.description,
        type: ExtensionStoreType.Plugin,
        schema: extension.settingsSchema,
        rawSettings: await getSettings(extension.settingsId),
        extra: {
          pluginType: extension.pluginType,
          source: "plugin",
          isClientExposed: extension.isClientExposed,
          needsAppRestart: isExtensionRestartFlagVisible(
            extension.needsAppRestart,
          ),
        },
      }),
    ),
  );
