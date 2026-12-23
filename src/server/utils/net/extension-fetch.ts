import { asBoolean, asString, getSettings } from "../settings/plugin-settings";
import { outgoingFetch, parseOutgoingTransport } from "./outgoing";

type ExtensionFetch = (url: string, init?: RequestInit) => Promise<Response>;

export const extensionFetch =
  (settingsId: string): ExtensionFetch =>
  async (url, init) => {
    const settings = await getSettings(settingsId);
    const { proxyOverrideEnabled, proxyOverrideUrls, outgoingTransport } = settings;
    return outgoingFetch(
      url,
      (init ?? {}) as Parameters<typeof outgoingFetch>[1],
      parseOutgoingTransport(asString(outgoingTransport)),
      {
        proxyOverrideEnabled: asBoolean(asString(proxyOverrideEnabled)),
        proxyOverrideUrls: Array.isArray(proxyOverrideUrls)
          ? proxyOverrideUrls
          : asString(proxyOverrideUrls),
      },
    );
  };
