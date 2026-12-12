import { isRecord } from "./utils/is-record";

export type ShortcutBinding = {
  key?: string;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
};

export type ShortcutKind = "single" | "numeric";

export type ShortcutActionMeta = {
  id: string;
  kind: ShortcutKind;
  defaultBinding: ShortcutBinding;
  displayName?: string;
  description?: string;
  source?: "builtin" | "plugin";
  editable?: boolean;
  disabled?: boolean;
};

export type ClientShortcut = ShortcutActionMeta & {
  moduleUrl: string;
};

export type ShortcutsConfig = {
  bindings: Record<string, ShortcutBinding>;
  custom: ClientShortcut[];
};

export const SHORTCUT_ACTIONS: ShortcutActionMeta[] = [
  { id: "focus-search", kind: "single", defaultBinding: { key: "/" } },
];
const MODIFIER_KEYS = ["ctrl", "meta", "alt", "shift"] as const;
const BINDING_KEYS = new Set(["key", ...MODIFIER_KEYS]);

export const isShortcutBindingShape = (
  value: unknown,
): value is ShortcutBinding => {
  if (!isRecord(value)) return false;
  if ("key" in value && typeof value.key !== "string") return false;
  return MODIFIER_KEYS.every(
    (mod) => !(mod in value) || typeof value[mod] === "boolean",
  );
};

export const hasOnlyBindingKeys = (value: object): boolean =>
  Object.keys(value).every((key) => BINDING_KEYS.has(key));

const _hasModifier = (binding: ShortcutBinding): boolean =>
  Boolean(binding.ctrl || binding.meta || binding.alt || binding.shift);

const _normalizeBinding = (
  action: ShortcutActionMeta,
  value: unknown,
): ShortcutBinding | null => {
  if (!isShortcutBindingShape(value) || !hasOnlyBindingKeys(value)) return null;
  const binding: ShortcutBinding = {};
  if (typeof value.key === "string") binding.key = value.key;
  for (const mod of MODIFIER_KEYS) {
    if (typeof value[mod] === "boolean") binding[mod] = value[mod];
  }
  if (action.kind === "numeric") {
    delete binding.key;
    return _hasModifier(binding) ? binding : null;
  }
  return binding.key ? binding : null;
};

export const parseShortcutsMap = (
  value: unknown,
  actions: ShortcutActionMeta[] = SHORTCUT_ACTIONS,
): Record<string, ShortcutBinding> | null => {
  if (!isRecord(value)) return null;
  const actionById = new Map(actions.map((a) => [a.id, a]));
  const result: Record<string, ShortcutBinding> = {};
  for (const [id, binding] of Object.entries(value)) {
    const action = actionById.get(id);
    if (!action) continue;
    const normalized = _normalizeBinding(action, binding);
    if (!normalized) return null;
    result[id] = normalized;
  }
  return result;
};
