import { isSameExtID } from "../utils/extension-support/extension-id";
import { getCoreTranslator } from "../render/theme-assets";
import { getEngineByManifestId, getEngineMap } from "./engines/catalog";
import { getEngineExtensionMeta } from "./engines/extension-meta";
import {
  getPluginExtensionMeta,
  getCommandInstanceById,
} from "./commands/registry";
import {
  getSlotPlugins,
  getSlotPluginById,
  getSlotExtensionMeta,
} from "./slots/registry";
import {
  getInterceptorMeta,
  getInterceptorBySettingsId,
} from "./interceptors/registry";
import { fieldOptionsIn, isToolkitPart } from "./toolkit/parts";
import { withProxySwitch } from "./toolkit/ignore-proxy";
import { getPartlessBySettingsId, getPartlessMeta } from "./toolkit/partless";
import { withGateSwitch } from "./middleware/settings-gate";
import { cardFieldsOf } from "./shared-settings";
import { getSearchBarActionExtensionMeta } from "./search-bar/registry";
import { getThemeExtensionMeta } from "./themes/registry";
import {
  getTransportExtensionMeta,
  getTransport,
  getTransportByManifestId,
} from "./transports/registry";
import {
  getAutocompleteExtensionMeta,
  getAutocompleteProviderById,
} from "./autocomplete/registry";
import { getShortcutExtensionMeta } from "./shortcuts/registry";
import {
  getFaviconProviderById,
  getFaviconProviderMetas,
} from "./favicon/registry";
import {
  getSearchResultTabById,
  getSearchResultTabExtensionMeta,
  getSearchResultTabs,
} from "./search-result-tabs/registry";
import type { SettingField } from "../../shared/settings/setting-field";
import type {
  AutocompleteProvider,
  BangCommand,
  ExtensionMeta,
  FaviconProvider,
  GetFieldOptions,
  PartlessExtension,
  QueryInterceptor,
  SearchEngine,
  SearchResultTab,
  SlotPlugin,
  Transport,
} from "../types/extension";

const TRANSPORT_SUFFIX = "-transport";
const AUTOCOMPLETE_SUFFIX = "-autocomplete";
const FAVICON_SUFFIX = "-favicon";

interface ResolvedExtension {
  engine: SearchEngine | null;
  command: BangCommand | null;
  slot: SlotPlugin | null;
  interceptor: QueryInterceptor | null;
  tab: SearchResultTab | null;
  partless: PartlessExtension | null;
  transport: Transport | null;
  autocomplete: AutocompleteProvider | null;
  favicon: FaviconProvider | null;
}

type LiveTarget = NonNullable<ResolvedExtension[keyof ResolvedExtension]>;

type OptionsHost = {
  getFieldOptions?: GetFieldOptions;
  pluginManifest?: { settingsSchema?: SettingField[]; getFieldOptions?: GetFieldOptions };
};

const _exposure = (command?: boolean, slot?: boolean): boolean | undefined =>
  command || slot || (command === slot ? slot : undefined);

const _isToolkitSlot = (id: string): boolean => {
  const slot = findSlotBySettingsId(id);
  return slot !== null && isToolkitPart(slot);
};

const _withCommand = (slot: ExtensionMeta, commands: ExtensionMeta[]): ExtensionMeta => {
  const command = commands.find(({ id }) => id === slot.id);
  if (!command) return slot;
  const { type, pluginType, trigger } = command;
  return {
    ...slot,
    ...(_isToolkitSlot(slot.id) && { type, pluginType, trigger }),
    settings: { ...command.settings, ...slot.settings },
    isClientExposed: _exposure(command.isClientExposed, slot.isClientExposed),
    needsAppRestart: command.needsAppRestart || slot.needsAppRestart,
    defaultFeedUrls: command.defaultFeedUrls,
  };
};

const _isToolkitCard = (id: string): boolean => {
  const { command, slot, interceptor, tab, partless } = resolveExtension(id);
  return [command, slot, interceptor, tab, partless].some(
    (part) => part !== null && isToolkitPart(part),
  );
};

export const getExtensionMetaGroups = async (
  locale?: string,
  isOwner = false,
) => {
  const coreT = await getCoreTranslator();
  const [plugins, slots, interceptors, searchBar, tabs, partless] = await Promise.all([
    getPluginExtensionMeta(coreT, locale),
    getSlotExtensionMeta(coreT, locale),
    getInterceptorMeta(locale),
    getSearchBarActionExtensionMeta(),
    getSearchResultTabExtensionMeta(locale),
    getPartlessMeta(locale),
  ]);
  const pluginCards = cardFieldsOf([
    ...plugins,
    ...slots,
    ...interceptors,
    ...searchBar,
    ...tabs,
    ...partless,
  ]);
  const [engines, themes, transports, autocomplete, shortcuts, favicon] =
    await Promise.all([
      getEngineExtensionMeta(coreT, locale, pluginCards),
      getThemeExtensionMeta(),
      getTransportExtensionMeta(pluginCards),
      getAutocompleteExtensionMeta(),
      getShortcutExtensionMeta(),
      getFaviconProviderMetas(),
    ]);
  const withSwitches = (metas: ExtensionMeta[]): Promise<ExtensionMeta[]> =>
    Promise.all(
      metas.map(async (meta) => {
        const gated = await withGateSwitch(meta, locale);
        return isOwner && _isToolkitCard(meta.id)
          ? withProxySwitch(gated, locale)
          : gated;
      }),
    );
  const slotIds = new Set(slots.map((slot) => slot.id));
  const merged = slots.map((slot) => _withCommand(slot, plugins));
  const bangs = new Map(
    merged
      .filter((slot) => slot.pluginType === "command")
      .map((slot) => [slot.id, slot]),
  );
  return {
    engines,
    plugins: await withSwitches(
      plugins
        .filter((plugin) => bangs.has(plugin.id) || !slotIds.has(plugin.id))
        .map((plugin) => bangs.get(plugin.id) ?? plugin),
    ),
    slots: await withSwitches(merged.filter((slot) => !bangs.has(slot.id))),
    interceptors: await withSwitches(interceptors),
    searchBar,
    tabs: await withSwitches(tabs),
    partless: await withSwitches(partless),
    themes,
    transports,
    autocomplete,
    shortcuts,
    favicon,
  };
};

const getAllExtensionMeta = async (): Promise<ExtensionMeta[]> =>
  Object.values(await getExtensionMetaGroups(undefined, true)).flat();

export const findExtensionMeta = async (
  id: string,
): Promise<ExtensionMeta | null> =>
  (await getAllExtensionMeta()).find((e) => e.id === id) ?? null;

const findSlotBySettingsId = (id: string): SlotPlugin | null => {
  const slotId = getSlotPlugins().find((s) => isSameExtID(s.settingsId ?? s.id, id))?.id;
  return slotId ? getSlotPluginById(slotId) : null;
};

const findTabBySettingsId = (id: string): SearchResultTab | null => {
  const tabId = getSearchResultTabs().find((t) => (t.settingsId ?? t.id) === id)
    ?.id;
  return tabId ? getSearchResultTabById(tabId) : null;
};

export const resolveExtension = (id: string): ResolvedExtension => ({
  engine: getEngineMap()[id] ?? getEngineByManifestId(id),
  command: getCommandInstanceById(id) ?? null,
  slot: findSlotBySettingsId(id),
  interceptor: getInterceptorBySettingsId(id),
  tab: findTabBySettingsId(id),
  partless: getPartlessBySettingsId(id),
  transport:
    (id.endsWith(TRANSPORT_SUFFIX) ? getTransport(id) : null) ??
    getTransportByManifestId(id),
  autocomplete: id.endsWith(AUTOCOMPLETE_SUFFIX)
    ? (getAutocompleteProviderById(id) ?? null)
    : null,
  favicon: id.endsWith(FAVICON_SUFFIX)
    ? (getFaviconProviderById(id) ?? null)
    : null,
});

const liveTargets = (resolved: ResolvedExtension): LiveTarget[] => {
  const entries: Array<LiveTarget | null> = [
    resolved.engine,
    resolved.slot,
    resolved.interceptor,
    resolved.command,
    resolved.tab,
    resolved.partless,
    resolved.transport,
    resolved.autocomplete,
    resolved.favicon,
  ];
  return entries.filter((entry): entry is LiveTarget => entry !== null);
};

const bindOptionsProvider = (
  host: OptionsHost | null | undefined,
  locale?: string,
): GetFieldOptions | null => {
  const inWords = host && fieldOptionsIn(host, locale);
  if (inWords) return inWords;
  if (typeof host?.getFieldOptions === "function") {
    return host.getFieldOptions.bind(host);
  }
  if (typeof host?.pluginManifest?.getFieldOptions === "function") {
    return host.pluginManifest.getFieldOptions.bind(host.pluginManifest);
  }
  return null;
};

const _hasField = (host: { settingsSchema?: SettingField[] } | undefined, key: string): boolean =>
  !!host?.settingsSchema?.some((field) => field.key === key);

const _declares = (target: LiveTarget, key: string): boolean =>
  "settingsSchema" in target && _hasField(target, key);

export const findOptionsProvider = (
  id: string,
  key: string,
  locale?: string,
): GetFieldOptions | null => {
  const targets = liveTargets(resolveExtension(id));
  const owners = targets.filter((target) => _declares(target, key));
  const manifests = targets
    .map((target: OptionsHost) => target.pluginManifest)
    .filter((manifest) => _hasField(manifest, key));
  for (const target of [...owners, ...manifests, ...targets]) {
    const provider = bindOptionsProvider(target, locale);
    if (provider) return provider;
  }
  return null;
};
