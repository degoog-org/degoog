import { ExtensionStoreType } from "../../types/extension";
import { removeSettings } from "../../utils/settings/plugin-settings";
import { forgetShortcutBindings } from "../../utils/settings/shortcuts-settings";
import { CORE_SETTINGS_IDS } from "../../utils/settings/core-settings-ids";
import { purgeEngineRefs } from "../engines/engine-purge";
import { settingsClaims } from "../shared-ids";
import { settingsIdsForInstalled } from "./item-specs";

export const purgeItemSettings = async (
  type: ExtensionStoreType,
  installedAs: string,
): Promise<void> => {
  const ids = settingsIdsForInstalled(type, installedAs);
  const claims = await settingsClaims();
  const leaving = claims.filter((c) => c.type === type && c.folder === installedAs);
  const stillUsed = new Set(
    claims.filter((c) => !leaving.includes(c)).flatMap((c) => c.ids),
  );
  const unused = new Set(
    [...ids, ...leaving.flatMap((c) => c.ids)]
      .map((id) => id.toLowerCase())
      .filter((id) => !stillUsed.has(id) && !CORE_SETTINGS_IDS.has(id)),
  );
  for (const id of unused) await removeSettings(id);
  if (type === ExtensionStoreType.Engine)
    await purgeEngineRefs([...ids, installedAs.toLowerCase()]);
  if (type === ExtensionStoreType.Shortcut) await forgetShortcutBindings(ids);
};
