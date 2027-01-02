import { commandBuiltinsDir } from "./builtins-dir";
import type { BangCommand, ExtensionMeta, HomeCards, Translate } from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import {
  initPlugin,
  loadPluginAssets,
  lockinNameSpace,
  lockinSettingsId,
  noteOldCommand,
} from "../../utils/extension-support/plugin-assets";
import {
  asString,
  getSettings,
  isDisabled,
  joinSettings,
  moveSettings,
  type SettingValue,
} from "../../utils/settings/plugin-settings";
import { loadWords } from "../toolkit/words";
import { getDefaultEngineBangConfig, getEngineMap as getSearchEngineMap } from "../engines/catalog";
import { pluginsDir } from "../../utils/paths";
import { claimPerSide } from "../deprecated/side";
import { isOldOnly } from "../deprecated/old-only";
import { createRegistry } from "../registry-factory";
import { noteTaken, noteTrigger } from "../toolkit/news";
import { isToolkitPart } from "../toolkit/parts";
import { isPluginManifest } from "../plugin-manifest";
import { sharedSchema } from "../manifest-schema";
import { isEngineBangAllowed } from "../../search/engine-bang";
import type { EngineConfig } from "../../types/search";
import { makeExtID, folderFromExtID, isSameExtID } from "../../utils/extension-support/extension-id";
import { buildExtensionMeta, metaTranslator, translateSchema } from "../extension-meta";
import { logger } from "../../utils/logger";
import {
  isExtensionRestartFlagVisible,
} from "../../utils/extension-support/restart-state";

interface CommandEntry {
  id: string;
  folder: string;
  trigger: string;
  displayName: string;
  instance: BangCommand;
}

let userAliases: Record<string, string> = {};

function getEngineShortcuts(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [id, engine] of Object.entries(getSearchEngineMap())) {
    if (engine.bangShortcut) map.set(engine.bangShortcut, id);
  }
  return map;
}

function isBangCommand(val: unknown): val is BangCommand {
  return (
    typeof val === "object" &&
    val !== null &&
    "name" in val &&
    typeof (val as BangCommand).name === "string" &&
    "trigger" in val &&
    typeof (val as BangCommand).trigger === "string" &&
    "execute" in val &&
    typeof (val as BangCommand).execute === "function"
  );
}

const commandSourceMap = new Map<string, "builtin" | "plugin">();
const seenTriggers = new Set<string>();
const triggerOwners = new Map<string, string>();

const _ownId = (entry: CommandEntry): string => makeExtID(entry.folder, "command");

const movedIds = new Set<string>();

async function _joinManifest(entry: CommandEntry, id: string): Promise<void> {
  const { getSlotPluginById } = await import("../slots/registry");
  try {
    const moved = await moveSettings(_ownId(entry), id, {
      keepDisabled: !getSlotPluginById(id),
    });
    if (moved) movedIds.add(id);
    entry.id = id;
    lockinSettingsId(entry.folder, id);
  } catch (err) {
    entry.instance.pluginManifest = undefined;
    logger.warn("commands", `could not move the settings of ${entry.id} to ${id}`, err);
  }
}

export const joinCommandRows = async (
  rows: Record<string, Record<string, SettingValue>>,
): Promise<Record<string, Record<string, SettingValue>>> => {
  const { getSlotPluginById } = await import("../slots/registry");
  const out: Record<string, Record<string, SettingValue>> = {};
  for (const [id, values] of Object.entries(rows)) {
    const key = id.toLowerCase();
    out[key] = { ...out[key], ...values };
  }
  for (const entry of registry.items()) {
    const from = _ownId(entry);
    const to = entry.id.toLowerCase();
    if (from === to || !out[from]) continue;
    out[to] = joinSettings(out[from], out[to], {
      keepDisabled: !getSlotPluginById(entry.id),
    });
    delete out[from];
  }
  return out;
};

async function _reapplyMoved(): Promise<void> {
  if (movedIds.size === 0) return;
  const { reapplyStored } = await import("../settings-sync");
  for (const id of movedIds) {
    if (await isDisabled(id)) continue;
    await reapplyStored(id).catch((err) =>
      logger.warn("commands", `could not apply the moved settings of ${id}`, err),
    );
  }
  movedIds.clear();
}

const registry = createRegistry<CommandEntry>({
  dirs: () => [{ dir: commandBuiltinsDir, source: "builtin" }, { dir: pluginsDir() }],
  match: (mod) => {
    const Export = mod.default ?? mod.command ?? mod.Command;
    const instance: BangCommand =
      typeof Export === "function"
        ? new (Export as new () => BangCommand)()
        : (Export as BangCommand);
    if (!isBangCommand(instance)) return null;
    if (isPluginManifest(mod.plugin)) instance.pluginManifest = mod.plugin;
    else if (instance.pluginManifest && !isPluginManifest(instance.pluginManifest)) {
      instance.pluginManifest = undefined;
    }
    return {
      id: "",
      folder: "",
      trigger: instance.trigger,
      displayName: instance.name,
      instance,
    };
  },
  reset: () => {
    seenTriggers.clear();
    triggerOwners.clear();
  },
  onLoad: async (entry, { entryPath, folderName, source }) => {
    /** @deprecated old extension system */
    if (!claimPerSide(seenTriggers, entry.trigger)) {
      if (isToolkitPart(entry.instance)) {
        noteTaken(folderName, entry.trigger, triggerOwners.get(entry.trigger));
      }
      return false;
    }
    triggerOwners.set(entry.trigger, folderName);
    noteTrigger(folderName);
    entry.folder = folderName;
    entry.id = _ownId(entry);
    const sharedId = entry.instance.pluginManifest?.id;
    if (sharedId) await _joinManifest(entry, sharedId);
    commandSourceMap.set(entry.id, source);
    entry.instance.t = await loadWords(entryPath);
    lockinNameSpace(folderName, `commands/${entry.id}`);
    if (isToolkitPart(entry.instance)) lockinSettingsId(folderName, entry.id);
    else noteOldCommand(folderName, entry.id);
    if (!(await isDisabled(entry.id))) {
      const template = await loadPluginAssets(
        entryPath,
        folderName,
        entry.id,
        source,
      );
      await initPlugin(entry.instance, entryPath, entry.id, template, {
        pluginId: folderName,
      });
    }
  },
  debugTag: "commands",
});

async function loadAliases(): Promise<void> {
  const { readFile } = await import("fs/promises");
  const { aliasesFile } = await import("../../utils/paths");

  try {
    const raw = await readFile(aliasesFile(), "utf-8");
    const parsed = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      userAliases = parsed as Record<string, string>;
    }
  } catch (err) {
    logger.debug("commands", "command aliases file read failed", err);
    userAliases = {};
  }
}

export async function initPlugins(): Promise<void> {
  await loadAliases();
  await registry.init();
  await _reapplyMoved();
}

export async function reloadCommands(bust = false): Promise<void> {
  await loadAliases();
  await (bust ? registry.reload() : registry.refresh());
  await _reapplyMoved();
}

function getCommandSource(id: string): "builtin" | "plugin" {
  return commandSourceMap.get(id) ?? "plugin";
}

export const getCommandFolder = (id: string): string | undefined =>
  registry.items().find((c) => c.id === id)?.folder;

export const getCommandSettingsId = (folder: string): string =>
  registry.items().find((c) => c.folder === folder)?.id ?? makeExtID(folder, "command");

export function getCommandInstanceById(id: string): BangCommand | undefined {
  return registry.items().find((c) => isSameExtID(c.id, id))?.instance;
}

const _describes = async (instance: BangCommand): Promise<boolean> => {
  try {
    return (await instance.describesImages?.()) ?? true;
  } catch (err) {
    logger.warn("commands", `${instance.name} could not say whether it describes images`, err);
    return false;
  }
};

export const getImageQueryCommands = async (): Promise<BangCommand[]> => {
  const out: BangCommand[] = [];
  for (const entry of registry.items()) {
    if (typeof entry.instance.imageQuery !== "function") continue;
    if (await isDisabled(entry.id)) continue;
    if (await _describes(entry.instance)) out.push(entry.instance);
  }
  return out;
};

export const getCommandHomeCards = (): { id: string; homeCards?: HomeCards }[] =>
  registry.items().map(({ id, instance }) => ({
    id,
    homeCards:
      typeof instance.homeCards === "function"
        ? instance.homeCards.bind(instance)
        : instance.homeCards,
  }));

export function getAllCommandTranslators(): {
  namespace: string;
  translator: Translate;
}[] {
  return registry
    .items()
    .filter((c) => !!c.instance.t)
    .map((c) => ({ namespace: `commands/${c.id}`, translator: c.instance.t! }));
}

function getCommandMap(): Map<
  string,
  { instance: BangCommand; id: string }
> {
  const map = new Map<string, { instance: BangCommand; id: string }>();
  for (const cmd of registry.items()) {
    map.set(cmd.trigger, { instance: cmd.instance, id: cmd.id });
    for (const alias of cmd.instance.aliases ?? []) {
      map.set(alias, { instance: cmd.instance, id: cmd.id });
    }
  }
  for (const [alias, cmd] of Object.entries(userAliases)) {
    if (!map.has(alias)) {
      const target = map.get(cmd);
      if (target) map.set(alias, target);
    }
  }
  return map;
}

type CommandRegistryEntry = {
  id?: string;
  trigger: string;
  name: string;
  description: string;
  aliases: string[];
  naturalLanguagePhrases?: string[];
  category?: string;
};

const _metaTranslator = (
  entry: CommandEntry,
  locale: string | undefined,
): ((path: string, fallback: string) => string) => {
  const namespace =
    getCommandSource(entry.id) === "builtin"
      ? folderFromExtID(entry.id, "command")
      : _ownId(entry);
  return metaTranslator(namespace, entry.instance.t, locale);
};

export const getEngineShortcutName = (shortcut: string): string | undefined => {
  const engineId = getEngineShortcuts().get(shortcut);
  return engineId ? getSearchEngineMap()[engineId]?.name : undefined;
};

export function getCommandRegistry(locale?: string): CommandRegistryEntry[] {
  const entries: CommandRegistryEntry[] = registry.items().map((c) => {
    const builtinAliases = c.instance.aliases ?? [];
    const extraAliases = Object.entries(userAliases)
      .filter(([, target]) => target === c.trigger)
      .map(([alias]) => alias);
    const phrases = c.instance.naturalLanguagePhrases;
    const category = getCommandSource(c.id) === "plugin" ? "Plugins" : "Built-in";
    const { name, description } = c.instance;
    const say = locale ? _metaTranslator(c, locale) : undefined;
    return {
      id: c.id,
      trigger: c.instance.trigger,
      name: say?.("name", name) ?? name,
      description: say?.("description", description) ?? description,
      aliases: [...builtinAliases, ...extraAliases],
      category,
      ...(phrases && phrases.length > 0
        ? { naturalLanguagePhrases: phrases }
        : {}),
    };
  });

  for (const [shortcut, engineId] of getEngineShortcuts()) {
    const engine = getSearchEngineMap()[engineId];
    if (engine) {
      entries.push({
        trigger: shortcut,
        name: `${engine.name} only`,
        description: `Search only ${engine.name}`,
        aliases: [],
        category: "Engine shortcuts",
      });
    }
  }

  return entries;
}

export async function getFilteredCommandRegistry(
  bangs: EngineConfig = getDefaultEngineBangConfig(),
  locale?: string,
): Promise<CommandRegistryEntry[]> {
  const full = getCommandRegistry(locale);
  const configuredTriggers = new Set<string>();

  await Promise.all(
    registry.items().map(async (entry) => {
      if (await isDisabled(entry.id)) return;
      const configured = entry.instance.isConfigured
        ? await entry.instance.isConfigured()
        : true;
      if (configured) configuredTriggers.add(entry.instance.trigger);
    }),
  );

  for (const [shortcut, engineId] of getEngineShortcuts()) {
    if (!(await isEngineBangAllowed(engineId, bangs))) continue;
    configuredTriggers.add(shortcut);
  }

  return full.filter((c) => configuredTriggers.has(c.trigger));
}

type CommandApiEntry = CommandRegistryEntry & {
  naturalLanguage: boolean;
};

export async function getCommandsApiResponse(bangs?: EngineConfig): Promise<{
  commands: CommandApiEntry[];
}> {
  const full = await getFilteredCommandRegistry(bangs);
  const commands: CommandApiEntry[] = await Promise.all(
    full.map(async (entry) => {
      const naturalLanguage = entry.id
        ? (await getSettings(entry.id)).naturalLanguage === "true"
        : false;
      return { ...entry, naturalLanguage };
    }),
  );
  return { commands };
}

const NATURAL_LANGUAGE_FIELD: SettingField = {
  key: "naturalLanguage",
  label: "Natural language",
  type: "toggle",
  description:
    "When on, typing the trigger or phrase without ! runs the command and shows search results below.",
};

function schemaWithNaturalLanguage(
  schema: SettingField[],
  naturalLanguagePhrases: string[] | undefined,
  field: SettingField,
): SettingField[] {
  if (schema.some((f) => f.key === "naturalLanguage")) return schema;
  const hasPhrases =
    Array.isArray(naturalLanguagePhrases) && naturalLanguagePhrases.length > 0;
  if (!hasPhrases) return schema;
  return [...schema, field];
}

const _commandSchema = (
  entry: CommandEntry,
  coreT?: Translate,
  locale?: string,
): SettingField[] => {
  const naturalLangField: SettingField = coreT
    ? {
        ...NATURAL_LANGUAGE_FIELD,
        label:
          coreT("settings-page.schema.natural-language.label") ||
          NATURAL_LANGUAGE_FIELD.label,
        description:
          coreT("settings-page.schema.natural-language.description") ||
          NATURAL_LANGUAGE_FIELD.description,
      }
    : NATURAL_LANGUAGE_FIELD;
  const schema = schemaWithNaturalLanguage(
    entry.instance.settingsSchema ?? [],
    entry.instance.naturalLanguagePhrases,
    naturalLangField,
  );
  return translateSchema(_ownId(entry), schema, entry.instance.t, locale);
};

export const getCommandSchema = (
  id: string,
  coreT?: Translate,
  locale?: string,
): SettingField[] => {
  const entry = registry.items().find((c) => c.id === id);
  return entry ? _commandSchema(entry, coreT, locale) : [];
};

export async function getPluginExtensionMeta(
  coreT?: Translate,
  locale?: string,
): Promise<ExtensionMeta[]> {
  const results: ExtensionMeta[] = [];
  const middlewareSettings = await getSettings("middleware");

  for (const entry of registry.items()) {
    if (entry.instance.hideWhenUnconfigured === true) {
      const configured = entry.instance.isConfigured
        ? await entry.instance.isConfigured()
        : true;
      if (!configured) continue;
    }
    const manifest = entry.instance.pluginManifest;
    const schema = sharedSchema(manifest, _commandSchema(entry, coreT, locale));
    let rawSettings = await getSettings(entry.id);
    if (
      getCommandSource(entry.id) === "plugin" &&
      schema.some((f) => f.key === "useAsSettingsGate")
    ) {
      const middlewareId = makeExtID(entry.folder, "middleware");
      if (asString(middlewareSettings.settingsGate).trim() === `plugin:${middlewareId}`) {
        rawSettings = { ...rawSettings, useAsSettingsGate: "true" };
      }
    }
    const say = _metaTranslator(entry, locale);
    const meta = await buildExtensionMeta({
      part: entry.instance,
      locale,
      id: entry.id,
      displayName: manifest?.name ?? say("name", entry.displayName),
      description: manifest?.description ?? say("description", entry.instance.description),
      type: "command",
      schema,
      rawSettings,
      extra: {
        pluginType: "command",
        trigger: entry.trigger,
        source: commandSourceMap.get(entry.id) ?? "plugin",
        isClientExposed: entry.instance.isClientExposed,
        /** @deprecated old extension system */
        usesOldSystem: isOldOnly(entry),
        needsAppRestart: isExtensionRestartFlagVisible(
          entry.instance.needsAppRestart,
        ),
      },
    });
    const inst = entry.instance as unknown as Record<string, unknown>;
    if (Array.isArray(inst.defaultFeedUrls)) {
      meta.defaultFeedUrls = inst.defaultFeedUrls as string[];
    }
    results.push(meta);
  }

  return results;
}

export type BangMatch =
  | { type: "command"; command: BangCommand; commandId: string; args: string }
  | { type: "engine"; engineId: string; query: string };

export function matchBangCommand(query: string): BangMatch | null {
  const trimmed = query.trim();

  let trigger: string;
  let args: string;

  if (trimmed.startsWith("!")) {
    const withoutBang = trimmed.slice(1);
    const spaceIdx = withoutBang.indexOf(" ");
    trigger = spaceIdx === -1 ? withoutBang : withoutBang.slice(0, spaceIdx);
    args = spaceIdx === -1 ? "" : withoutBang.slice(spaceIdx + 1);
  } else {
    const trailingMatch = trimmed.match(/\s!(\S+)$/);
    if (!trailingMatch) return null;
    trigger = trailingMatch[1];
    args = trimmed.slice(0, trailingMatch.index!).trim();
  }

  const lowerTrigger = trigger.toLowerCase();

  const map = getCommandMap();
  const cmdEntry = map.get(lowerTrigger);
  if (cmdEntry)
    return {
      type: "command",
      command: cmdEntry.instance,
      commandId: cmdEntry.id,
      args,
    };

  const engineId = getEngineShortcuts().get(lowerTrigger);
  if (engineId) return { type: "engine", engineId, query: args };

  return null;
}
