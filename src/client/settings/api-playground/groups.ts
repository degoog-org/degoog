import { EASTER_EGG_GROUP, type ApiOperation, type ApiSourceKind } from "../../../shared/api-doc";
import type { PlaygroundGroup } from "./group-section";

const t = window.scopedT("core");

const GROUPS_KEY = "api-playground.groups";
const DEFAULT_ICON = "fa-solid fa-cube";

const CORE_ICONS: Readonly<Record<string, string>> = {
  search: "fa-solid fa-magnifying-glass",
  commands: "fa-solid fa-terminal",
  extensions: "fa-solid fa-puzzle-piece",
  store: "fa-solid fa-store",
  indexer: "fa-solid fa-database",
  settings: "fa-solid fa-gear",
  media: "fa-solid fa-image",
  [EASTER_EGG_GROUP]: "fa-solid fa-egg",
};

const SOURCE_ICONS: Readonly<Record<Exclude<ApiSourceKind, "core">, string>> = {
  plugin: "fa-solid fa-puzzle-piece",
  engine: "fa-solid fa-bolt",
  uovadipasqua: "fa-solid fa-egg",
};

const _newGroup = (key: string, op: ApiOperation): PlaygroundGroup =>
  op.source === "core"
    ? {
        key,
        heading: `${GROUPS_KEY}.${op.group}.title`,
        desc: `${GROUPS_KEY}.${op.group}.desc`,
        icon: CORE_ICONS[op.group] ?? DEFAULT_ICON,
        operations: [],
      }
    : {
        key,
        heading: op.group,
        desc: t(`api-playground.ui.source-${op.source}-desc`, { id: op.sourceId ?? op.group }),
        icon: SOURCE_ICONS[op.source],
        operations: [],
      };

const CORE_ORDER = Object.keys(CORE_ICONS);

const _rank = (group: PlaygroundGroup): number => {
  const index = CORE_ORDER.indexOf(group.operations[0]?.group ?? "");
  return group.operations[0]?.source !== "core" ? CORE_ORDER.length + 1 : index === -1 ? CORE_ORDER.length : index;
};

const _byPlaygroundOrder = (a: PlaygroundGroup, b: PlaygroundGroup): number =>
  _rank(a) - _rank(b) || a.heading.localeCompare(b.heading);

export const groupsOf = (operations: ApiOperation[]): PlaygroundGroup[] => {
  const groups = new Map<string, PlaygroundGroup>();
  for (const op of operations) {
    const key = `${op.source}-${op.group}`;
    const group = groups.get(key) ?? _newGroup(key, op);
    group.operations.push(op);
    groups.set(key, group);
  }
  return [...groups.values()].sort(_byPlaygroundOrder);
};
