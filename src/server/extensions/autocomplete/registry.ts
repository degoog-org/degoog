import {
  type AutocompleteContext,
  type AutocompleteProvider,
  type ExtensionMeta,
  ExtensionStoreType,
  OUTGOING_TRANSPORT_SETTING_KEY,
  type RichSuggestion,
} from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import {
  asBoolean,
  asString,
  getSettings,
  maskSecrets,
  mergeDefaults,
} from "../../utils/settings/plugin-settings";
import { autocompleteDir } from "../../utils/paths";
import { autocompleteCache } from "../../utils/cache/cache";
import { transportPicks } from "../transports/registry";
import { createRegistry } from "../registry-factory";
import { makeExtID } from "../../utils/extension-support/extension-id";
import { logger } from "../../utils/logger";
import { signSuggestionThumbnails } from "../../utils/net/proxy-sign";
import { buildProviderContext } from "./context";
import { mergeSuggestions } from "./merge";
import { AUTOCOMPLETE_TIMEOUT_MS, withTimeout } from "../../utils/net/with-timeout";
import { extensionReadmeExists } from "../../utils/extension-support/extension-docs";
import {
  isExtensionRestartFlagVisible,
} from "../../utils/extension-support/restart-state";
import {
  outgoingTransportField,
  PROXY_OVERRIDE_ENABLED_FIELD,
  PROXY_OVERRIDE_URLS_FIELD,
} from "../engines/setting-fields";
import { withoutSearches } from "../known-secrets";

interface PluginEntry {
  id: string;
  displayName: string;
  instance: AutocompleteProvider;
}

function isAutocompleteProvider(val: unknown): val is AutocompleteProvider {
  return (
    typeof val === "object" &&
    val !== null &&
    "name" in val &&
    typeof (val as AutocompleteProvider).name === "string" &&
    "getSuggestions" in val &&
    typeof (val as AutocompleteProvider).getSuggestions === "function"
  );
}

const pluginRegistry = createRegistry<PluginEntry>({
  dirs: () => [{ dir: autocompleteDir() }],
  match: (mod) => {
    const Export = mod.default ?? mod.provider ?? mod.Provider;
    const instance: AutocompleteProvider =
      typeof Export === "function"
        ? new (Export as new () => AutocompleteProvider)()
        : (Export as AutocompleteProvider);
    if (!isAutocompleteProvider(instance)) return null;
    return { id: "", displayName: instance.name, instance };
  },
  onLoad: async (entry, { folderName }) => {
    entry.id = makeExtID(folderName, "autocomplete");
    const stored = await getSettings(entry.id);
    if (entry.instance.configure && entry.instance.settingsSchema?.length) {
      entry.instance.configure(
        mergeDefaults(stored, entry.instance.settingsSchema),
      );
    }
  },
  allowFlatFiles: true,
  debugTag: "autocomplete",
});

const OUTGOING_TRANSPORT_FIELD = outgoingTransportField(
  "The outgoing HTTP client to use for this autocomplete provider.",
);

const CORE_FIELD_KEYS = new Set([
  OUTGOING_TRANSPORT_SETTING_KEY,
  "score",
  PROXY_OVERRIDE_ENABLED_FIELD.key,
  PROXY_OVERRIDE_URLS_FIELD.key,
]);

const SCORE_FIELD: SettingField = {
  key: "score",
  label: "Score",
  type: "number",
  default: "1",
  description:
    "Priority multiplier for this provider. Higher values mean its suggestions appear first in the merged list.",
  advanced: true,
};

function _all(): {
  id: string;
  displayName: string;
  instance: AutocompleteProvider;
}[] {
  return pluginRegistry.items();
}

export function getAutocompleteProviderById(
  id: string,
): AutocompleteProvider | undefined {
  return _all().find((p) => p.id === id)?.instance;
}

export async function getSuggestionsFromProviders(query: string): Promise<
  {
    text: string;
    source: string;
    rich?: RichSuggestion;
  }[]
> {
  const cacheKey = `ac:${query}`;
  const cached = await autocompleteCache.get(cacheKey);
  if (cached) {
    logger.debug(
      "autocomplete",
      `cache hit qLen=${query.length} suggestions=${cached.length}`,
    );
    return signSuggestionThumbnails(cached);
  }

  const all = _all();

  const tasks = await Promise.all(
    all.map(async (p) => {
      const stored = await getSettings(p.id);
      if (asBoolean(stored.disabled)) return null;
      const score = Math.max(parseFloat(asString(stored.score)) || 1, 0.1);
      return {
        provider: p.instance,
        ctx: await buildProviderContext(p.id),
        score,
        name: p.displayName,
      };
    }),
  );

  const active = tasks.filter(Boolean).sort((a, b) => b!.score - a!.score) as {
    provider: AutocompleteProvider;
    ctx: AutocompleteContext;
    score: number;
    name: string;
  }[];

  if (active.length === 0) return [];

  logger.debug(
    "autocomplete",
    `querying ${active.length} provider(s): ${active.map((p) => p.name).join(", ")}`,
  );

  const settled = await Promise.allSettled(
    active.map(async ({ provider, ctx, name }) => {
      const t0 = performance.now();
      const results = await withTimeout(
        Promise.resolve(provider.getSuggestions(query, ctx)),
        AUTOCOMPLETE_TIMEOUT_MS,
        `autocomplete ${name}`,
      );
      logger.debug(
        "autocomplete",
        `${name} returned ${results.length} suggestion(s) in ${Math.round(performance.now() - t0)}ms`,
      );
      return { results, name };
    }),
  );

  const providerResults = await Promise.all(
    settled.map(async (result, i) => {
      if (result.status === "rejected") {
        logger.warn(
          "autocomplete",
          `${active[i].name} failed`,
          await withoutSearches(result.reason),
        );
        return { results: [], name: active[i].name };
      }
      return result.value;
    }),
  );

  const merged = mergeSuggestions(providerResults, query);

  logger.debug("autocomplete", `merged ${merged.length} suggestion(s)`);

  if (merged.length > 0) await autocompleteCache.set(cacheKey, merged);
  return signSuggestionThumbnails(merged);
}

export async function getAutocompleteExtensionMeta(): Promise<ExtensionMeta[]> {
  const { names: transportOptions, labels: transportLabels } =
    await transportPicks();
  const results: ExtensionMeta[] = [];

  for (const p of _all()) {
    const providerSchema: SettingField[] = p.instance.settingsSchema ?? [];
    const userSchema = providerSchema.filter((f) => !CORE_FIELD_KEYS.has(f.key));
    const transportDefault =
      providerSchema.find((f) => f.key === OUTGOING_TRANSPORT_SETTING_KEY)?.default ??
      OUTGOING_TRANSPORT_FIELD.default;

    const scoreDefault =
      providerSchema.find((f) => f.key === "score")?.default ??
      SCORE_FIELD.default;

    const transportField: SettingField = {
      ...OUTGOING_TRANSPORT_FIELD,
      options: transportOptions,
      optionLabels: transportLabels,
      default: transportDefault,
    };

    const scoreField: SettingField = { ...SCORE_FIELD, default: scoreDefault };

    const proxyUrlsField: SettingField = {
      ...PROXY_OVERRIDE_URLS_FIELD,
      secret: providerSchema.some(
        (f) => f.key === PROXY_OVERRIDE_URLS_FIELD.key && f.secret,
      ),
    };

    const schema: SettingField[] = [
      scoreField,
      transportField,
      PROXY_OVERRIDE_ENABLED_FIELD,
      proxyUrlsField,
      ...userSchema,
    ];
    const rawSettings = await getSettings(p.id);
    const maskedSettings = maskSecrets(rawSettings, schema);

    const { exists: docsExist } = await extensionReadmeExists(p.id);

    results.push({
      id: p.id,
      displayName: p.displayName,
      description: "",
      type: ExtensionStoreType.Autocomplete,
      configurable: true,
      settingsSchema: schema,
      settings: maskedSettings,
      defaultEnabled: true,
      needsAppRestart: isExtensionRestartFlagVisible(p.instance.needsAppRestart),
      extensionDocsAvailable: docsExist,
    });
  }

  return results;
}

export async function initAutocomplete(bust = false): Promise<void> {
  await (bust ? pluginRegistry.reload() : pluginRegistry.init());
  if (bust) await autocompleteCache.clear();
}
