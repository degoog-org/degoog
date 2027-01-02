import {
  type ExtensionMeta,
  ExtensionStoreType,
  OUTGOING_TRANSPORT_SETTING_KEY,
  SEARCH_TYPE_OVERRIDE_SETTING_KEY,
  type Translate,
} from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import {
  asBoolean,
  getSettings,
  getTypeOverride,
  maskSecrets,
} from "../../utils/settings/plugin-settings";
import { transportPicks } from "../transports/registry";
import { extensionReadmeExists } from "../../utils/extension-support/extension-docs";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { DEGOOG_ENGINE_ID } from "./builtins/degoog";
import {
  isExtensionRestartFlagVisible,
} from "../../utils/extension-support/restart-state";
import { manifestOf } from "./entries";
import { mergedSettings } from "./engine-settings";
import {
  isOnPluginCard,
  secretFieldsOf,
  sharedKeysOf,
  withSharedFields,
} from "../shared-settings";
import { translateSchema } from "../extension-meta";
import { allEngineEntries } from "./loader";
import {
  getDefaultEngineBangConfig,
  getDefaultEngineConfig,
  getEngineMap,
} from "./catalog";
import { resolveTypes } from "./search-types";
import { primaryType } from "../../../shared/search-types";
import {
  CUSTOM_USER_AGENTS_FIELD,
  OUTGOING_TRANSPORT_FIELD,
  PROXY_OVERRIDE_ENABLED_FIELD,
  PROXY_OVERRIDE_URLS_FIELD,
  SCORE_FIELD,
  TIMEOUT_FIELD,
} from "./setting-fields";

export const getEngineExtensionMeta = async (
  coreT?: Translate,
  locale?: string,
  pluginCards: ReadonlySet<string> = new Set(),
): Promise<ExtensionMeta[]> => {
  const items = allEngineEntries();
  const engineMap = getEngineMap();
  const results: ExtensionMeta[] = [];
  const { names: transportOptions, labels: transportLabels } =
    await transportPicks();

  const baseScoreField = coreT
    ? {
        ...SCORE_FIELD,
        label: coreT("settings-page.schema.score.label") || SCORE_FIELD.label,
        description:
          coreT("settings-page.schema.score.description") ||
          SCORE_FIELD.description,
      }
    : SCORE_FIELD;

  const baseTransportField = coreT
    ? {
        ...OUTGOING_TRANSPORT_FIELD,
        label:
          coreT("settings-page.schema.outgoing-transport.label") ||
          OUTGOING_TRANSPORT_FIELD.label,
        description:
          coreT("settings-page.schema.outgoing-transport.description") ||
          OUTGOING_TRANSPORT_FIELD.description,
      }
    : OUTGOING_TRANSPORT_FIELD;

  const timeoutField = coreT
    ? {
        ...TIMEOUT_FIELD,
        label:
          coreT("settings-page.schema.timeout.label") || TIMEOUT_FIELD.label,
        description:
          coreT("settings-page.schema.timeout.description") ||
          TIMEOUT_FIELD.description,
      }
    : TIMEOUT_FIELD;

  const settings = await getInstanceSettings();
  const indexerOn = asBoolean(settings.degoogIndexerEnabled);

  const defaults = getDefaultEngineConfig();
  const bangDefaults = getDefaultEngineBangConfig();
  for (const entry of items) {
    if (entry.id === DEGOOG_ENGINE_ID && !indexerOn) continue;
    const instance = engineMap[entry.id];
    const engineSchema = instance?.settingsSchema ?? [];

    const engineTransportField = engineSchema.find(
      (f) => f.key === OUTGOING_TRANSPORT_SETTING_KEY,
    );
    const engineScoreField = engineSchema.find((f) => f.key === "score");

    const transportDefault =
      engineTransportField?.default ?? OUTGOING_TRANSPORT_FIELD.default;

    const transportField: SettingField = {
      ...baseTransportField,
      options: transportOptions,
      optionLabels: transportLabels,
      default: transportDefault,
    };

    const scoreField: SettingField = engineScoreField
      ? {
          ...baseScoreField,
          default: engineScoreField.default ?? baseScoreField.default,
        }
      : baseScoreField;

    const pluginT = entry.instance.t;
    const manifest = manifestOf(entry);
    const onPluginCard = isOnPluginCard(manifest, pluginCards);
    const sharedKeys = sharedKeysOf(manifest);
    const cardFields = onPluginCard
      ? engineSchema.filter((f) => !sharedKeys.has(f.key))
      : withSharedFields(engineSchema, manifest);
    const engineSchemaFiltered = cardFields.filter(
      (f) =>
        f.key !== OUTGOING_TRANSPORT_SETTING_KEY &&
        f.key !== "score" &&
        f.key !== SEARCH_TYPE_OVERRIDE_SETTING_KEY,
    );
    const translatedEngineSchema = translateSchema(entry.id, engineSchemaFiltered, pluginT, locale);

    const override = await getTypeOverride(entry.id);
    const effectiveTypes = resolveTypes(entry.searchTypes, override);
    const typesDisplay = entry.searchTypes.join(",");
    const typeOverrideField: SettingField = {
      key: SEARCH_TYPE_OVERRIDE_SETTING_KEY,
      label: "Engine type override",
      type: "text",
      default: typesDisplay,
      description:
        "Override which tabs this engine runs in. Use a single type (e.g. images) or comma-separated for multiple (e.g. web,keywords). Leave blank to use the default.",
      advanced: true,
      placeholder: typesDisplay,
    };

    const schema: SettingField[] = [
      scoreField,
      transportField,
      timeoutField,
      CUSTOM_USER_AGENTS_FIELD,
      PROXY_OVERRIDE_ENABLED_FIELD,
      PROXY_OVERRIDE_URLS_FIELD,
      typeOverrideField,
      ...translatedEngineSchema,
    ];
    const rawSettings = onPluginCard
      ? await getSettings(entry.id)
      : await mergedSettings(entry);
    const maskedSettings = maskSecrets(rawSettings, [
      ...secretFieldsOf(engineSchema, manifest),
      ...schema,
    ]);
    const { exists } = await extensionReadmeExists(entry.id);

    results.push({
      id: entry.id,
      displayName: entry.displayName,
      description: entry.description ?? "",
      primaryType: primaryType(effectiveTypes),
      searchTypes: effectiveTypes,
      type: ExtensionStoreType.Engine,
      configurable: true,
      settingsSchema: schema,
      settings: maskedSettings,
      extensionDocsAvailable: exists,
      defaultEnabled: defaults[entry.id],
      defaultBangEnabled: bangDefaults[entry.id],
      bangShortcut: instance?.bangShortcut,
      source: entry.source,
      compatibilityLayer: entry.compatibilityLayer,
      needsAppRestart: isExtensionRestartFlagVisible(instance?.needsAppRestart),
    });
  }

  return results;
};
