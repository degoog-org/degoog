import type { PluginManifest, PluginRoute, SearchEngine } from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import type { EngineFilters } from "../../../shared/engines/engine-filters";
import type { EngineOrigin } from "../../../shared/engines/engine-origins";
import { ENGINE_INPUT, type EngineInput } from "../../../shared/engines/engine-input";
import type { RegistrySource } from "../registry-factory";
import type { CompatEntry } from "../compatibility-layer/registry";

export interface PluginEntry {
  id: string;
  displayName: string;
  searchTypes: string[];
  description?: string;
  site?: string;
  logo?: string;
  instance: SearchEngine;
  folder?: string;
  routes?: PluginRoute[];
  disabledByDefault?: boolean;
  source?: RegistrySource;
  compatibilityLayer?: string;
  filters?: EngineFilters;
  regions?: string[];
  input?: EngineInput;
  pluginManifest?: PluginManifest;
}

export type AnyEngineEntry = PluginEntry | CompatEntry;

export interface EngineCatalogEntry {
  id: string;
  displayName: string;
  disabledByDefault?: boolean;
  searchTypes: string[];
  primaryType: string;
  filters?: EngineFilters;
  regions?: string[];
  input: EngineInput;
  origin: EngineOrigin;
}

export const inputOf = (entry: AnyEngineEntry): EngineInput =>
  ("input" in entry ? entry.input : undefined) ?? ENGINE_INPUT.TEXT;

export const manifestOf = (
  entry: AnyEngineEntry,
): PluginManifest | undefined => entry.instance.pluginManifest;

export const manifestKeys = (entry: AnyEngineEntry): Set<string> =>
  new Set(
    (manifestOf(entry)?.settingsSchema ?? []).map((f: SettingField) => f.key),
  );
