import {
  INVALIDATE_SCOPE,
  isOwnEvent,
  onInvalidate,
  publishInvalidate,
  type InvalidatePayload,
} from "../utils/cache/cache-valkey";
import { logger } from "../utils/logger";
import {
  getSettings,
  mergeDefaults,
  type SettingValue,
} from "../utils/settings/plugin-settings";
import type { PluginManifest } from "../types/extension";
import type { SettingField } from "../../shared/settings/setting-field";
import { reconfigureManifestEngines } from "./engines/catalog";
import { reconfigureManifestTransports } from "./transports/registry";
import { engineFullSchema } from "./engines/engine-settings";
import { hasPanelCard } from "./deprecated/panel-card";
import { everyVersion, onSide } from "./deprecated/side";
import { applyFaviconSettings } from "./favicon/registry";
import { hookSchema } from "./plugin-manifest";
import { resolveExtension } from "./resolve";

type ExtSettings = Record<string, SettingValue>;

const NS = "settings-sync";

type Configurable = {
  configure?: (settings: ExtSettings) => void;
  settingsSchema?: SettingField[];
  pluginManifest?: PluginManifest;
};

const _withDefaults = (
  target: Configurable | null,
  settings: ExtSettings,
  schema: SettingField[] = target ? hookSchema(target) : [],
): void => {
  target?.configure?.(mergeDefaults(settings, schema));
};

const _orderedHooksOf = (id: string): ({ priority?: number } | null)[] => {
  const { slot, interceptor } = resolveExtension(id);
  return [slot, interceptor];
};

const _hooksOf = (id: string): (Configurable | null)[] => {
  const { command, slot, interceptor, tab, partless } = resolveExtension(id);
  return [command, slot, interceptor, tab, partless];
};

/** @deprecated old extension system */
const _configureOld = async (
  id: string,
  settings: ExtSettings,
  configured: (Configurable | null)[],
): Promise<void> => {
  const own = hasPanelCard(id)
    ? await onSide("old", () => getSettings(id))
    : settings;
  for (const hook of onSide("old", () => _hooksOf(id)))
    if (!configured.includes(hook)) _withDefaults(hook, own);
};

const applyExtSettings = async (
  id: string,
  settings: ExtSettings,
): Promise<void> => {
  const resolved = resolveExtension(id);
  const { engine } = resolved;
  if (engine && !engine.pluginManifest) {
    _withDefaults(engine, settings, engineFullSchema(engine));
  }
  const hooks = onSide("new", () => _hooksOf(id));
  for (const hook of hooks) _withDefaults(hook, settings);
  await _configureOld(id, settings, hooks);
  if (!resolved.transport?.pluginManifest) resolved.transport?.configure?.(settings);
  _withDefaults(resolved.autocomplete, settings);
  if (resolved.favicon) applyFaviconSettings(id, settings);

  if (settings.priority === undefined) return;

  const parsed = parseInt(String(settings.priority), 10);
  const priority = isNaN(parsed) ? 0 : parsed;
  /** @deprecated old extension system */
  for (const hook of everyVersion(() => _orderedHooksOf(id)))
    hook.priority = priority;
};

export const syncExtSettings = async (
  id: string,
  settings: ExtSettings,
): Promise<void> => {
  await applyExtSettings(id, settings);
  await reconfigureManifestEngines(id);
  await reconfigureManifestTransports(id);
  await publishInvalidate(INVALIDATE_SCOPE.EXTENSION_SETTINGS, id);
};

export const reapplyStored = async (id: string): Promise<void> => {
  await applyExtSettings(id, await getSettings(id));
  await reconfigureManifestEngines(id);
  await reconfigureManifestTransports(id);
};

export const palantir = (payload: InvalidatePayload): void => {
  if (
    payload.scope !== INVALIDATE_SCOPE.EXTENSION_SETTINGS ||
    isOwnEvent(payload)
  ) {
    return;
  }

  const id = payload.key;
  if (!id) {
    logger.warn(NS, "ignoring settings event without an extension id");
    return;
  }

  reapplyStored(id).catch((err) =>
    logger.error(NS, `failed to apply synced settings for ${id}`, err),
  );
};

export const openPalantir = (): (() => void) => onInvalidate(palantir);
