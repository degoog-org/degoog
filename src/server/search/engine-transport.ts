import { getEngineDefaultTransport } from "../extensions/engines/catalog";
import { safeToLog } from "../extensions/known-secrets";
import { resolveTransport } from "../extensions/transports/registry";
import { logger } from "../utils/logger";
import { parseOutgoingTransport } from "../utils/net/outgoing";
import {
  asString,
  getSettings,
  type SettingValue,
} from "../utils/settings/plugin-settings";

export const pickEngineTransport = (
  engineSettingsId: string | undefined,
  settings: Record<string, SettingValue>,
): string => {
  const chosen = asString(settings.outgoingTransport);
  if (chosen || !engineSettingsId) return parseOutgoingTransport(chosen);
  return parseOutgoingTransport(getEngineDefaultTransport(engineSettingsId));
};

export const transportHandlesChallenges = (transport: string): boolean =>
  resolveTransport(transport).handlesChallenges === true;

export const engineHandlesChallenges = async (
  engineSettingsId: string | undefined,
): Promise<boolean> => {
  try {
    const settings = engineSettingsId ? await getSettings(engineSettingsId) : {};
    return transportHandlesChallenges(pickEngineTransport(engineSettingsId, settings));
  } catch (err) {
    logger.debug("engine", "could not tell whether the transport handles challenges", await safeToLog(err));
    return false;
  }
};
