import type { SettingField } from "../../../shared/settings/setting-field";
import type { PluginManifest, Translate } from "../../types/extension";
import { makeExtID } from "../../utils/extension-support/extension-id";
import { bootCircuitFromPath } from "../../utils/extension-support/translation-circuit";
import { metaTranslator } from "../extension-meta";
import { buildContext, type Given } from "./context";
import type { ExtensionDefinition, ToolkitContext, ToolkitField } from "./types";

const PART_KINDS = ["command", "slot", "interceptor", "tab"] as const;

type PartKind = (typeof PART_KINDS)[number];

interface CorePart {
  settingsId?: string;
}

export interface ExtensionHome {
  folder: string;
  definition: ExtensionDefinition;
  schema: SettingField[];
  manifest?: PluginManifest;
  parts: CorePart[];
  t: Translate;
  nameIn: (locale?: string) => string;
  context: <T extends object>(given: Given<T>) => Promise<ToolkitContext & T>;
  start: () => Promise<void>;
}

const _asText = (value: string | number | boolean | undefined): string | undefined =>
  value === undefined ? undefined : String(value);

const _asField = ({ default: usual, min, max, step, ...field }: ToolkitField): SettingField => {
  const values = { default: usual, min, max, step };
  const given = Object.entries(values).filter(([, value]) => value !== undefined);
  return { ...field, ...Object.fromEntries(given.map(([key, value]) => [key, _asText(value)])) };
};

const _defaultId = (folder: string, kind: PartKind): string =>
  kind === "interceptor" ? `interceptor-${folder}` : makeExtID(folder, kind);

const _manifest = (
  folder: string,
  definition: ExtensionDefinition,
  kinds: PartKind[],
  settingsSchema: SettingField[],
): PluginManifest | undefined => {
  if (!definition.id && kinds.length < 2) return undefined;
  const { name, description } = definition;
  return { id: definition.id ?? _defaultId(folder, kinds[0]), name, description, settingsSchema };
};

const _once = (run: () => Promise<void>): (() => Promise<void>) => {
  let running: Promise<void> | undefined;
  return () =>
    (running ??= run().catch((err: unknown) => {
      running = undefined;
      throw err;
    }));
};

export const openHome = async (
  definition: ExtensionDefinition,
  folder: string,
  dir: string,
): Promise<ExtensionHome> => {
  const t = await bootCircuitFromPath(dir);
  const kinds = PART_KINDS.filter((kind) => definition[kind]);
  const fields: ToolkitField[] = [definition, ...kinds.map((kind) => definition[kind])].flatMap(
    (owner) => owner?.settingsSchema ?? [],
  );
  const schema = fields.map(_asField);
  const manifest = _manifest(folder, definition, kinds, schema);
  const parts: CorePart[] = [];
  const settingsId = (): string =>
    manifest?.id ?? parts.find((part) => part.settingsId)?.settingsId ?? makeExtID(folder, "command");
  const context: ExtensionHome["context"] = (given) =>
    buildContext({ folder, dir, t, schema, settingsId: settingsId() }, given);
  return {
    folder,
    definition,
    schema,
    manifest,
    parts,
    t,
    nameIn: (locale) =>
      metaTranslator(settingsId(), t, locale)("name", definition.name),
    context,
    start: _once(async () => definition.init?.(await context({}))),
  };
};
