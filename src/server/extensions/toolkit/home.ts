import type { SettingField } from "../../../shared/settings/setting-field";
import type { PluginManifest, Translate } from "../../types/extension";
import { makeExtID } from "../../utils/extension-support/extension-id";
import {
  metaTranslator,
  translateChoices,
  translateSchema,
} from "../extension-meta";
import { buildContext, type Given } from "./context";
import { openWords } from "./words";
import type {
  ExtensionDefinition,
  ToolkitContext,
  ToolkitField,
} from "./types";

const PART_KINDS = ["command", "slot", "interceptor", "tab"] as const;

type PartKind = (typeof PART_KINDS)[number];

interface CorePart {
  settingsId?: string;
}

export interface ShownMeta {
  displayName: string;
  description: string;
  schema: SettingField[];
}

export interface ExtensionHome {
  folder: string;
  definition: ExtensionDefinition;
  schema: SettingField[];
  manifest?: PluginManifest;
  parts: CorePart[];
  t: Translate;
  settingsId: () => string;
  sayIn: (locale?: string) => (path: string, fallback: string) => string;
  nameIn: (locale?: string) => string;
  metaIn: <M extends ShownMeta>(meta: M, locale?: string) => M;
  context: <T extends object>(given: Given<T>) => Promise<ToolkitContext & T>;
  start: () => Promise<void>;
}

const _asText = (
  value: string | number | boolean | undefined,
): string | undefined => (value === undefined ? undefined : String(value));

const _asField = ({
  default: usual,
  min,
  max,
  step,
  ...field
}: ToolkitField): SettingField => {
  const values = { default: usual, min, max, step };
  const given = Object.entries(values).filter(
    ([, value]) => value !== undefined,
  );
  return {
    ...field,
    ...Object.fromEntries(given.map(([key, value]) => [key, _asText(value)])),
  };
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
  return {
    id: definition.id ?? _defaultId(folder, kinds[0]),
    name,
    description,
    settingsSchema,
  };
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
  const t = await openWords(dir, folder, definition.id);
  const kinds = PART_KINDS.filter((kind) => definition[kind]);
  const fields: ToolkitField[] = [
    definition,
    ...kinds.map((kind) => definition[kind]),
  ].flatMap((owner) => owner?.settingsSchema ?? []);
  const schema = fields.map(_asField);
  const manifest = _manifest(folder, definition, kinds, schema);
  const parts: CorePart[] = [];
  const settingsId = (): string =>
    manifest?.id ??
    parts.find((part) => part.settingsId)?.settingsId ??
    makeExtID(folder, "command");
  const context: ExtensionHome["context"] = (given) =>
    buildContext({ folder, dir, t, schema, settingsId: settingsId() }, given);
  const sayIn: ExtensionHome["sayIn"] = (locale) =>
    metaTranslator(settingsId(), t, locale);
  return {
    folder,
    definition,
    schema,
    manifest,
    parts,
    t,
    settingsId,
    sayIn,
    nameIn: (locale) => sayIn(locale)("name", definition.name),
    metaIn: (meta, locale) => {
      const say = sayIn(locale);
      return {
        ...meta,
        displayName: say("name", meta.displayName),
        description: meta.description && say("description", meta.description),
        schema: translateChoices(
          translateSchema(settingsId(), meta.schema, t, locale),
          say,
        ),
      };
    },
    context,
    start: _once(async () => definition.init?.(await context({}))),
  };
};
