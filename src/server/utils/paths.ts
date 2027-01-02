import { realpathSync } from "fs";
import { join, resolve, sep } from "path";

export const resolveContained = (
  root: string,
  ...parts: string[]
): string | null => {
  const base = resolve(root);
  const target = resolve(base, ...parts);
  if (target !== base && !target.startsWith(base + sep)) return null;
  return target;
};

export const resolveChild = (
  root: string,
  ...parts: string[]
): string | null => {
  const base = resolve(root);
  const target = resolveContained(base, ...parts);
  return target && target !== base ? target : null;
};

export const resolveRealChild = (
  root: string,
  ...parts: string[]
): string | null => {
  try {
    const base = realpathSync(root);
    const target = realpathSync(resolve(base, ...parts));
    if (target === base || !resolveContained(base, target)) return null;
    return target;
  } catch {
    return null;
  }
};

export const UPLOADS_SUBDIR = "uploads";

export const dataDir = (): string =>
  process.env.DEGOOG_DATA_DIR ?? join(process.cwd(), "data");

export const busDir = (): string => join(dataDir(), "bus");

export const pluginsDir = (): string =>
  process.env.DEGOOG_PLUGINS_DIR ?? join(dataDir(), "plugins");

export const enginesDir = (): string =>
  process.env.DEGOOG_ENGINES_DIR ?? join(dataDir(), "engines");

export const themesDir = (): string =>
  process.env.DEGOOG_THEMES_DIR ?? join(dataDir(), "themes");

export const transportsDir = (): string =>
  process.env.DEGOOG_TRANSPORTS_DIR ?? join(dataDir(), "transports");

export const aliasesFile = (): string =>
  process.env.DEGOOG_ALIASES_FILE ?? join(dataDir(), "aliases.json");

export const engineHostsFile = (): string =>
  process.env.DEGOOG_ENGINE_HOSTS_FILE ?? join(dataDir(), "engine-hosts.json");

export const pluginSettingsFile = (): string =>
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE ?? join(dataDir(), "plugin-settings.json");

export const defaultEnginesFile = (): string =>
  process.env.DEGOOG_DEFAULT_ENGINES_FILE ?? join(dataDir(), "default-engines.json");

export const settingsTokensFile = (): string =>
  process.env.DEGOOG_SETTINGS_TOKENS_FILE ?? join(dataDir(), "settings-tokens.json");

export const autocompleteDir = (): string =>
  process.env.DEGOOG_AUTOCOMPLETE_DIR ?? join(dataDir(), "autocomplete");

export const faviconDir = (): string =>
  process.env.DEGOOG_FAVICON_DIR ?? join(dataDir(), "favicon");

export const shortcutsDir = (): string =>
  process.env.DEGOOG_SHORTCUTS_DIR ?? join(dataDir(), "shortcuts");

export const blocklistFile = (): string =>
  process.env.DEGOOG_BLOCKLIST_FILE ?? join(dataDir(), "blocklist.json");

export const serverSettingsFile = (): string =>
  process.env.DEGOOG_SERVER_SETTINGS_FILE ?? join(dataDir(), "server-settings.json");

export const searchListsFile = (): string =>
  process.env.DEGOOG_SEARCH_LISTS_FILE ?? join(dataDir(), "search", "search-lists.json");

export const indexerDir = (): string =>
  process.env.DEGOOG_INDEXER_DIR ?? join(dataDir(), "indexer");

export const indexerConfigFile = (): string =>
  process.env.DEGOOG_INDEXER_CONFIG_FILE ?? join(indexerDir(), "indexer-config.json");

export const indexerTmpDir = (): string =>
  join(indexerDir(), "tmp");

export const indexerDbForType = (type: string): string =>
  join(indexerDir(), `index-${type}.db`);
