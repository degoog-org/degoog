import { existsSync } from "fs";
import { join } from "path";
import {
  type PluginManifest,
  SLOT_POSITION_SETTING_KEY,
  SLOT_SEARCH_TYPES_KEY,
} from "../../types/extension";
import { makeExtID } from "../../utils/extension-support/extension-id";
import type { SettingValue } from "../../utils/settings/plugin-settings";
import { commandBuiltinsDir } from "../commands/builtins-dir";
import type { LoadedExtension } from "../folder-loader";
import { pageSide } from "./side";

type Settings = Record<string, SettingValue>;
type Module = Record<string, unknown>;

interface PanelCard {
  id: string;
  keys: Set<string>;
}

const PANEL_KEYS = [
  "priority",
  SLOT_POSITION_SETTING_KEY,
  SLOT_SEARCH_TYPES_KEY,
];

const _panels = new Map<string, PanelCard>();

const _ownPanel = ({ plugin, slot, slotPlugin, default: main }: Module) =>
  plugin
    ? undefined
    : (slot ?? slotPlugin ?? (main as { slot?: unknown } | undefined)?.slot);

/** @deprecated old extension system */
export function keepPanelCards(loaded: LoadedExtension[]): void {
  for (const { base, mod, side } of loaded) {
    const card = mod.plugin as PluginManifest | undefined;
    if (side !== "new" || !card || !mod.slot) continue;
    const old = loaded.find(
      (other) => other.base === base && other.side === "old",
    );
    const id = makeExtID(base, "slot");
    const first = loaded.find((other) => makeExtID(other.base, "slot") === id);
    const isBuiltin = existsSync(join(commandBuiltinsDir, base.toLowerCase()));
    if (!old || !_ownPanel(old.mod) || first?.base !== base || isBuiltin)
      continue;
    const fields = card.settingsSchema?.map(({ key }) => key) ?? [];
    _panels.set(card.id.toLowerCase(), {
      id,
      keys: new Set([...PANEL_KEYS, ...fields]),
    });
  }
}

/** @deprecated old extension system */
export const hasPanelCard = (cardId: string): boolean =>
  _panels.has(cardId.toLowerCase());

/** @deprecated old extension system */
export const cardOfPanel = (panelId: string): string | undefined =>
  [..._panels].find(([, { id }]) => id === panelId)?.[0];

/** @deprecated old extension system */
export const withPanelCard = (
  cardId: string,
  store: Record<string, Settings>,
): Settings => {
  const own = store[cardId] ?? {};
  const panel = _panels.get(cardId);
  const saved = panel && store[panel.id];
  if (!saved || pageSide() === "old") return own;
  const carried = Object.entries(saved).filter(([key]) => panel.keys.has(key));
  const isOff = String(saved.disabled) === "true";
  return {
    ...Object.fromEntries(carried),
    ...(isOff && { [SLOT_SEARCH_TYPES_KEY]: [] }),
    ...own,
  };
};
