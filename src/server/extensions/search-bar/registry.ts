import {
  type ExtensionMeta,
  ExtensionStoreType,
  type SearchBarAction,
  type Translate,
} from "../../types/extension";
import {
  asString,
  getSettings,
  isDisabled,
} from "../../utils/settings/plugin-settings";
import { bootCircuitFromPath } from "../../utils/extension-support/translation-circuit";
import { pluginsDir } from "../../utils/paths";
import { isOldOnly } from "../deprecated/old-only";
import { createRegistry } from "../registry-factory";
import type { ShowSearchButtons } from "../toolkit/search-buttons";
import { getCommandSettingsId } from "../commands/registry";
import { buildExtensionMeta } from "../extension-meta";

interface PluginActions {
  pluginId: string;
  actions: SearchBarAction[];
  show?: ShowSearchButtons;
}

function isSearchBarAction(val: unknown): val is SearchBarAction {
  if (typeof val !== "object" || val === null) return false;
  const a = val as Record<string, unknown>;
  return (
    typeof a.id === "string" &&
    typeof a.label === "string" &&
    typeof a.type === "string" &&
    ["navigate", "bang", "custom"].includes(a.type as string)
  );
}

function isSearchBarActionArray(val: unknown): val is SearchBarAction[] {
  return Array.isArray(val) && val.every(isSearchBarAction);
}

const registry = createRegistry<PluginActions>({
  dirs: () => [{ dir: pluginsDir() }],
  match: (mod) => {
    if (mod.searchButtons) {
      return {
        pluginId: "",
        actions: [],
        show: mod.searchButtons as ShowSearchButtons,
      };
    }
    const actions =
      mod.searchBarActions ??
      (mod.default as Record<string, unknown>)?.searchBarActions;
    return isSearchBarActionArray(actions) ? { pluginId: "", actions } : null;
  },
  onLoad: async (item, { entryPath, folderName }) => {
    if (item.show) return;
    const t = await bootCircuitFromPath(entryPath);
    item.pluginId = folderName;
    item.actions = item.actions.map((action) => ({
      ...action,
      id: `${folderName}-${action.id}`,
      t,
    }));
  },
  debugTag: "search-bar",
});

export async function initSearchBarActions(): Promise<void> {
  await registry.init();
}

export async function getSearchBarActions(
  locale?: string,
): Promise<SearchBarAction[]> {
  const out: SearchBarAction[] = [];
  for (const { pluginId, actions, show } of registry.items()) {
    if (show) {
      out.push(...(await show(locale)));
      continue;
    }
    const pluginSettingsId = getCommandSettingsId(pluginId);
    if (await isDisabled(pluginSettingsId)) continue;
    const settings = await getSettings(pluginSettingsId);
    for (const action of actions) {
      const label = asString(settings.buttonLabel).trim() || action.label;
      out.push({ ...action, label });
    }
  }
  return out;
}

export async function reloadSearchBarActions(bust = true): Promise<void> {
  await (bust ? registry.reload() : registry.refresh());
}

export async function getSearchBarActionExtensionMeta(): Promise<
  ExtensionMeta[]
> {
  const out: ExtensionMeta[] = [];
  for (const item of registry.items()) {
    const { pluginId, actions } = item;
    if (actions.length === 0) continue;
    const action = actions[0];
    const schema =
      (
        action as SearchBarAction & {
          settingsSchema?: ExtensionMeta["settingsSchema"];
        }
      ).settingsSchema ?? [];
    if (schema.length === 0) continue;
    const id = getCommandSettingsId(pluginId);
    const name =
      (action as SearchBarAction & { name?: string }).name ?? pluginId;
    const description =
      (action as SearchBarAction & { description?: string }).description ?? "";
    out.push(
      await buildExtensionMeta({
        id,
        displayName: name,
        description,
        type: ExtensionStoreType.Plugin,
        schema,
        rawSettings: await getSettings(id),
        checkDocs: false,
        extra: {
          pluginType: "searchBarAction",
          source: "plugin",
          isClientExposed: action.isClientExposed,
          /** @deprecated old extension system */
          usesOldSystem: isOldOnly(item),
        },
      }),
    );
  }
  return out;
}

export function getAllSearchBarTranslators(): {
  namespace: string;
  translator: Translate;
}[] {
  return registry
    .items()
    .filter(({ actions }) => !!actions[0]?.t)
    .map(({ pluginId, actions }) => ({
      namespace: `search-bar/${pluginId}`,
      translator: actions[0].t!,
    }));
}
