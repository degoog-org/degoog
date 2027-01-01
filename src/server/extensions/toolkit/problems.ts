import { SlotPanelPosition } from "../../../shared/search-types";
import { HOME_POSITION, type ExtensionDefinition } from "./types";

const POSITIONS: string[] = [...Object.values(SlotPanelPosition), HOME_POSITION];

const EXTRA_EXPORTS = ["middleware", "searchBarActions"];

const _isFunction = (value: unknown): boolean => typeof value === "function";

const _isText = (value: unknown): boolean => typeof value === "string" && value.trim() !== "";

const CHECKS: ((definition: ExtensionDefinition) => string | false | undefined)[] = [
  ({ name }) => !_isText(name) && "extension({ ... }) needs a name",
  ({ command }) => command && !_isText(command.trigger) && 'command needs a trigger, such as "weather"',
  ({ command }) => command && !_isFunction(command.execute) && "command needs an execute function",
  ({ slot }) =>
    slot && !POSITIONS.includes(slot.position) && `slot needs a position, one of ${POSITIONS.join(", ")}`,
  ({ slot }) =>
    slot && slot.position !== HOME_POSITION && !_isFunction(slot.trigger) && "slot needs a trigger function that says when to show it",
  ({ slot }) => slot && !_isFunction(slot.execute) && "slot needs an execute function",
  ({ tab }) =>
    tab && !_isFunction(tab.executeSearch) && !_isText(tab.engineType) &&
    "tab needs executeSearch or an engineType",
  ({ interceptor }) =>
    interceptor && !_isFunction(interceptor.intercept) && "interceptor needs an intercept function",
  ({ routes }) => {
    const broken = routes?.find(({ path, handler }) => !_isText(path) || !_isFunction(handler));
    return broken && `route ${broken.path ?? "without a path"} needs a path and a handler`;
  },
];

export const extraExports = (mod: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(EXTRA_EXPORTS.filter((name) => mod[name]).map((name) => [name, mod[name]]));

export const findProblem = (definition: ExtensionDefinition): string | undefined => {
  for (const check of CHECKS) {
    const problem = check(definition);
    if (problem) return problem;
  }
  return undefined;
};
