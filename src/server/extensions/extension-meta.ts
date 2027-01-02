import type { ExtensionMeta, Translate } from "../types/extension";
import type { SettingField } from "../../shared/settings/setting-field";
import { maskSecrets, type SettingValue } from "../utils/settings/plugin-settings";
import { extensionReadmeExists } from "../utils/extension-support/extension-docs";
import { tuneCircuit } from "../utils/extension-support/translation-circuit";
import { metaInWords } from "./toolkit/parts";
import { proxyMarkdownImages } from "../utils/net/proxy-sign";

interface BuildMetaInput {
  part?: object;
  locale?: string;
  id: string;
  displayName: string;
  description: string;
  type: ExtensionMeta["type"];
  schema: SettingField[];
  rawSettings: Record<string, SettingValue>;
  hiddenSecrets?: SettingField[];
  checkDocs?: boolean;
  extra?: Partial<ExtensionMeta>;
}

export const buildExtensionMeta = async (
  given: BuildMetaInput,
): Promise<ExtensionMeta> => {
  const input = given.part
    ? metaInWords(given.part, given, given.locale)
    : given;
  const { id, schema, rawSettings, checkDocs = true } = input;
  const settings = maskSecrets(rawSettings, [...(input.hiddenSecrets ?? []), ...schema]);
  if (rawSettings["disabled"]) settings["disabled"] = rawSettings["disabled"];
  const meta: ExtensionMeta = {
    id,
    displayName: input.displayName,
    description: input.description ? proxyMarkdownImages(input.description) : input.description,
    type: input.type,
    configurable: schema.length > 0,
    settingsSchema: schema,
    settings,
    ...input.extra,
  };
  if (checkDocs) {
    const { exists } = await extensionReadmeExists(id);
    meta.extensionDocsAvailable = exists;
  }
  return meta;
};

const _ownNamespace = (id: string, t: Translate): string => {
  const namespaces = Object.values(t.translations).flatMap((bank) => Object.keys(bank));
  if (namespaces.includes(id)) return id;
  const [longest] = namespaces
    .filter((namespace) => namespace.includes("-") && id.endsWith(`-${namespace}`))
    .sort((a, b) => b.length - a.length);
  return longest ?? id;
};

export const metaTranslator = (
  id: string,
  t: Translate | undefined,
  locale?: string,
): ((path: string, fallback: string) => string) => {
  if (!t) return (_path, fallback) => fallback;
  const tuned = tuneCircuit(t, locale);
  const namespace = _ownNamespace(id, tuned);
  return (path, fallback) => {
    const key = `${namespace}.${path}`;
    const text = tuned(key);
    return text && text !== key ? text : fallback;
  };
};

export const translateSchema = (
  id: string,
  schema: SettingField[],
  t: Translate | undefined,
  locale?: string,
): SettingField[] => {
  if (!t) return schema;
  const say = metaTranslator(id, t, locale);
  return schema.map((field) => {
    const { key, label, description, placeholder } = field;
    return {
      ...field,
      label: say(`settings.${key}.label`, label),
      ...(description !== undefined
        ? { description: say(`settings.${key}.description`, description) }
        : {}),
      ...(placeholder !== undefined
        ? { placeholder: say(`settings.${key}.placeholder`, placeholder) }
        : {}),
    };
  });
};

export const translateChoices = (
  schema: SettingField[],
  say: (path: string, fallback: string) => string,
): SettingField[] => {
  const named = (text: string): string =>
    text.includes(".") ? say(text, text) : text;
  return schema.map((field) => {
    const { fieldset, optionLabels, optionsFrom } = field;
    return {
      ...field,
      ...(fieldset !== undefined ? { fieldset: named(fieldset) } : {}),
      ...(optionLabels !== undefined
        ? { optionLabels: optionLabels.map(named) }
        : {}),
      ...(optionsFrom
        ? {
            optionsFrom: {
              ...optionsFrom,
              ...(optionsFrom.refreshLabel !== undefined
                ? { refreshLabel: named(optionsFrom.refreshLabel) }
                : {}),
              ...(optionsFrom.emptyHint !== undefined
                ? { emptyHint: named(optionsFrom.emptyHint) }
                : {}),
            },
          }
        : {}),
    };
  });
};
