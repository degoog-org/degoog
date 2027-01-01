import type { SettingField } from "../../../shared/settings/setting-field";
import { getCoreTranslator } from "../../render/theme-assets";
import type { ExtensionMeta } from "../../types/extension";
import { goesThroughProxy } from "../../utils/net/outgoing";
import { asBoolean, getSettings } from "../../utils/settings/plugin-settings";

const IGNORE_PROXY = "ignoreProxy";

const _isTaken = (schema: SettingField[]): boolean =>
  schema.some(({ key }) => key === IGNORE_PROXY);

export const ignoresProxy = async (
  settingsId: string,
  schema: SettingField[],
): Promise<boolean> =>
  !_isTaken(schema) && asBoolean((await getSettings(settingsId))[IGNORE_PROXY]);

export const withProxySwitch = async (
  meta: ExtensionMeta,
  locale?: string,
): Promise<ExtensionMeta> => {
  if (_isTaken(meta.settingsSchema) || !(await goesThroughProxy())) return meta;
  const t = await getCoreTranslator();
  const say = (name: string): string =>
    String(t(`settings-page.schema.ignore-proxy.${name}`, undefined, locale));
  return {
    ...meta,
    configurable: true,
    settingsSchema: [
      ...meta.settingsSchema,
      {
        key: IGNORE_PROXY,
        type: "toggle",
        label: say("label"),
        description: say("description"),
        default: "false",
        advanced: true,
      },
    ],
  };
};
