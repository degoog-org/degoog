import {
  type ExtensionMeta,
  ExtensionStoreType,
  type Transport,
} from "../../types/extension";
import { FetchTransport } from "./builtins/fetch";
import { CurlTransport } from "./builtins/curl";
import { CurlImpersonateTransport } from "./builtins/curl-impersonate";
import { AutoTransport } from "./builtins/auto";
import { getSettings } from "../../utils/settings/plugin-settings";
import { isPluginManifest } from "../plugin-manifest";
import {
  manifestFieldsFor,
  secretFieldsOf,
  sharedKeysShownOn,
  withSharedFields,
  withSharedValues,
  type CardFields,
} from "../shared-settings";
import { isSameExtID } from "../../utils/extension-support/extension-id";
import { logger } from "../../utils/logger";
import type { SettingField } from "../../../shared/settings/setting-field";
import { transportsDir } from "../../utils/paths";
import { createRegistry } from "../registry-factory";
import { registerExtensionFolder } from "../../utils/extension-support/extension-docs";
import { buildExtensionMeta } from "../extension-meta";
import { mountTransportWs, pruneTransportWs } from "./ws-registry";
import { getTransportWsSession } from "./ws-session";
import {
  isExtensionRestartFlagVisible,
} from "../../utils/extension-support/restart-state";

const _builtins: Transport[] = [
  new FetchTransport(),
  new CurlTransport(),
  new CurlImpersonateTransport(),
  new AutoTransport(),
];

function _isTransport(val: unknown): val is Transport {
  return (
    typeof val === "object" &&
    val !== null &&
    "name" in val &&
    typeof (val as Transport).name === "string" &&
    "fetch" in val &&
    typeof (val as Transport).fetch === "function" &&
    "available" in val &&
    typeof (val as Transport).available === "function"
  );
}

const installedFolders = new WeakMap<Transport, string>();

async function _configureStored(instance: Transport): Promise<void> {
  if (!instance.configure) return;
  const stored = await withSharedValues(instance.name, instance.pluginManifest);
  if (Object.keys(stored).length > 0) instance.configure(stored);
}

const registry = createRegistry<Transport>({
  dirs: () => [{ dir: transportsDir() }],
  match: (mod) => {
    const Export = mod.default ?? mod.transport ?? mod.Transport;
    const instance: Transport =
      typeof Export === "function"
        ? new (Export as new () => Transport)()
        : (Export as Transport);
    if (!_isTransport(instance)) return null;
    if (isPluginManifest(mod.plugin)) instance.pluginManifest = mod.plugin;
    return instance;
  },
  canonicalIdKind: "transport",
  onLoad: async (instance, { folderName, canonicalId }) => {
    const name = canonicalId ?? folderName;
    instance.name = name;
    registerExtensionFolder(name, folderName);
    installedFolders.set(instance, folderName);
    await _configureStored(instance);
    if (instance.wsHandler) {
      const bindWsSession = (
        instance as Transport & {
          bindWsSession?: (session: ReturnType<typeof getTransportWsSession>) => void;
        }
      ).bindWsSession;
      if (bindWsSession) bindWsSession.call(instance, getTransportWsSession(name));
      mountTransportWs(name, instance.wsHandler);
    }
  },
  allowFlatFiles: true,
  debugTag: "transports",
});

const _all = (): Transport[] => [..._builtins, ...registry.items()];

export function getTransport(name: string): Transport | undefined {
  return _all().find((t) => t.name === name);
}

export const getInstalledTransports = (): {
  folder: string;
  transport: Transport;
}[] =>
  registry
    .items()
    .map((transport) => ({
      folder: installedFolders.get(transport) ?? transport.name,
      transport,
    }));

export const getTransportByManifestId = (manifestId: string): Transport | null =>
  _all().find((t) => isSameExtID(t.pluginManifest?.id, manifestId)) ?? null;

export const manifestTransportSchema = (manifestId: string): SettingField[] =>
  _all()
    .filter((t) => isSameExtID(t.pluginManifest?.id, manifestId))
    .flatMap((t) => manifestFieldsFor(t.settingsSchema ?? [], t.pluginManifest));

export async function reconfigureManifestTransports(settingsId: string): Promise<void> {
  for (const t of _all()) {
    const manifest = t.pluginManifest;
    if (!manifest) continue;
    if (!isSameExtID(manifest.id, settingsId) && t.name !== settingsId) continue;
    try {
      await _configureStored(t);
    } catch (err) {
      const { safeToLog } = await import("../known-secrets");
      logger.error(
        "transports",
        `failed to reconfigure ${t.name} from ${settingsId}`,
        await safeToLog(err),
      );
    }
  }
}

// Non-builtin transports can be disabled; keep those out of pickers.
const _enabledTransports = async (): Promise<Transport[]> => {
  const results: Transport[] = [];
  for (const t of _all()) {
    const settings = await getSettings(t.name);
    if (settings["disabled"] !== "true") results.push(t);
  }
  return results;
};

type TransportPicks = { names: string[]; labels: string[] };

export const transportPicks = async (): Promise<TransportPicks> => {
  const enabled = await _enabledTransports();
  return {
    names: enabled.map((t) => t.name),
    labels: enabled.map((t) => t.displayName ?? t.name),
  };
};

function getFallbackTransport(): Transport {
  return _builtins[0];
}

export function resolveTransport(name: string | undefined): Transport {
  if (!name) return getFallbackTransport();
  return getTransport(name) ?? getFallbackTransport();
}

export const getTransportSettingsId = (t: Pick<Transport, "name">): string =>
  t.name;

export async function getTransportExtensionMeta(
  pluginCards: CardFields = new Map(),
): Promise<ExtensionMeta[]> {
  const results: ExtensionMeta[] = [];
  for (const t of _all()) {
    const own = t.settingsSchema ?? [];
    const manifest = t.pluginManifest;
    const onPluginCard = sharedKeysShownOn(manifest, pluginCards);
    const schema = withSharedFields(own, manifest).filter(
      (f) => !onPluginCard.has(f.key),
    );
    const id = getTransportSettingsId(t);
    results.push(
      await buildExtensionMeta({
        id,
        displayName: t.displayName ?? t.name,
        description: t.description ?? "",
        type: ExtensionStoreType.Transport,
        schema,
        rawSettings: await withSharedValues(id, manifest, onPluginCard),
        hiddenSecrets: secretFieldsOf(own, manifest),
        extra: { needsAppRestart: isExtensionRestartFlagVisible(t.needsAppRestart) },
      }),
    );
  }
  return results;
}

export async function initTransports(bust = false): Promise<void> {
  await (bust ? registry.reload() : registry.init());
  pruneTransportWs(
    new Set(registry.items().filter((t) => t.wsHandler).map((t) => t.name)),
  );
}
