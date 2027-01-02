import type { ExtensionMeta } from "../../types/extension";
import { getCoreTranslator } from "../../render/theme-assets";
import {
  asString,
  getSettings,
  setSettings,
} from "../../utils/settings/plugin-settings";
import { getLoginByCard } from "./registry";
import { GATE_SETTINGS_ID } from "../../utils/settings/core-settings-ids";

export { GATE_SETTINGS_ID };
export const GATE_KEY = "settingsGate";
export const GATE_SWITCH = "useAsSettingsGate";

const _valueFor = (middlewareId: string): string => `plugin:${middlewareId}`;

const _selected = async (): Promise<string> =>
  asString((await getSettings(GATE_SETTINGS_ID))[GATE_KEY]).trim();

export const isSettingsGate = async (middlewareId: string): Promise<boolean> =>
  (await _selected()) === _valueFor(middlewareId);

export const switchSettingsGate = async (
  middlewareId: string,
  on: boolean,
): Promise<void> => {
  if (!on && !(await isSettingsGate(middlewareId))) return;
  const stored = await getSettings(GATE_SETTINGS_ID);
  await setSettings(GATE_SETTINGS_ID, {
    ...stored,
    [GATE_KEY]: on ? _valueFor(middlewareId) : "",
  });
};

export const withGateSwitch = async (
  meta: ExtensionMeta,
  locale?: string,
): Promise<ExtensionMeta> => {
  const login = getLoginByCard(meta.id);
  if (!login?.id) return meta;
  const t = await getCoreTranslator();
  const say = (name: string): string =>
    String(t(`settings-page.schema.settings-gate.${name}`, undefined, locale));
  return {
    ...meta,
    configurable: true,
    settingsSchema: [
      ...meta.settingsSchema,
      {
        key: GATE_SWITCH,
        type: "toggle",
        label: say("label"),
        description: say("description"),
      },
    ],
    settings: {
      ...meta.settings,
      [GATE_SWITCH]: String(await isSettingsGate(login.id)),
    },
  };
};
