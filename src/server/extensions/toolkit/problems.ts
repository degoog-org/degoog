import { SlotPanelPosition } from "../../../shared/search-types";
import {
  HEADER_POSITION,
  HOME_POSITION,
  type ExtensionDefinition,
} from "./types";

const PAGE_PLACES: string[] = [HOME_POSITION, HEADER_POSITION];

const POSITIONS: string[] = [
  ...Object.values(SlotPanelPosition),
  ...PAGE_PLACES,
];

const OLD_EXPORTS = {
  middleware: "settingsLogin",
  searchBarActions: "searchButtons",
};

const _isFunction = (value: unknown): boolean => typeof value === "function";

const _isText = (value: unknown): boolean =>
  typeof value === "string" && value.trim() !== "";

const CHECKS: ((
  definition: ExtensionDefinition,
) => string | false | undefined)[] = [
  ({ name }) => !_isText(name) && "extension({ ... }) needs a name",
  ({ command }) =>
    command &&
    !_isText(command.trigger) &&
    'command needs a trigger, such as "weather"',
  ({ command }) =>
    command &&
    !_isFunction(command.execute) &&
    "command needs an execute function",
  ({ slot }) =>
    slot &&
    !POSITIONS.includes(slot.position) &&
    `slot needs a position, one of ${POSITIONS.join(", ")}`,
  ({ slot }) =>
    slot &&
    !PAGE_PLACES.includes(slot.position) &&
    !_isFunction(slot.trigger) &&
    "slot needs a trigger function that says when to show it",
  ({ slot }) =>
    slot && !_isFunction(slot.execute) && "slot needs an execute function",
  ({ tab }) =>
    tab &&
    !_isFunction(tab.executeSearch) &&
    !_isText(tab.engineType) &&
    "tab needs executeSearch or an engineType",
  ({ interceptor }) =>
    interceptor &&
    !_isFunction(interceptor.intercept) &&
    "interceptor needs an intercept function",
  ({ searchButtons }) =>
    searchButtons &&
    !Array.isArray(searchButtons) &&
    !_isFunction(searchButtons) &&
    "searchButtons needs to be a list, such as [{ ... }], or a function that gives one back",
  ({ settingsLogin }) =>
    settingsLogin &&
    !_isFunction(settingsLogin.url) &&
    "settingsLogin needs a url function that says where to log in",
  ({ settingsLogin }) =>
    settingsLogin &&
    !_isFunction(settingsLogin.check) &&
    "settingsLogin needs a check function that says who may come in",
  ({ routes }) => {
    const broken = routes?.find(
      ({ path, handler }) => !_isText(path) || !_isFunction(handler),
    );
    return (
      broken &&
      `route ${broken.path ?? "without a path"} needs a path and a handler`
    );
  },
];

const _oldExport = (mod: Record<string, unknown>): string | undefined => {
  const [name, part] =
    Object.entries(OLD_EXPORTS).find(([each]) => mod[each]) ?? [];
  return (
    name &&
    `export const ${name} does nothing here. Put ${part} inside extension({ ... })`
  );
};

export const findProblem = (
  definition: ExtensionDefinition,
  mod: Record<string, unknown>,
): string | undefined => {
  for (const check of CHECKS) {
    const problem = check(definition);
    if (problem) return problem;
  }
  return _oldExport(mod);
};
