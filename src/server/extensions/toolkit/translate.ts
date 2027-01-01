import { logger } from "../../utils/logger";
import { isDefined } from "./define";
import { openHome } from "./home";
import { toCommand, toInterceptor, toRoute, toSlot, toTab } from "./parts";
import { extraExports, findProblem } from "./problems";
import type { ExtensionDefinition } from "./types";

type CoreModule = Record<string, unknown>;

const _translated = new WeakMap<ExtensionDefinition, Promise<CoreModule>>();

function _tellLoaded(folder: string, { command, slot, tab, interceptor, routes = [] }: ExtensionDefinition): void {
  const parts = [
    command && `!${command.trigger}`,
    slot && "slot",
    tab && "tab",
    interceptor && "interceptor",
    routes.length > 0 && `routes: ${routes.length}`,
  ];
  logger.info("extensions", `Loaded ${folder} (${parts.filter(Boolean).join(", ")})`);
}

const _toCoreModule = async (
  definition: ExtensionDefinition,
  folder: string,
  dir: string,
): Promise<CoreModule> => {
  const home = await openHome(definition, folder, dir);
  const { command, slot, tab, interceptor, routes } = definition;
  _tellLoaded(folder, definition);
  return {
    plugin: home.manifest,
    default: command && toCommand(home, command),
    slot: slot && toSlot(home, slot),
    tab: tab && toTab(home, tab),
    interceptor: interceptor && toInterceptor(home, interceptor),
    routes: routes?.map((route) => toRoute(home, route)),
  };
};

export const translate = async (
  mod: CoreModule,
  folder: string,
  dir: string,
): Promise<CoreModule> => {
  const definition = mod.default;
  if (!isDefined(definition)) {
    throw new TypeError("The file has to end with: export default extension({ ... })");
  }
  const problem = findProblem(definition);
  if (problem) throw new TypeError(problem);
  const translated = _translated.get(definition) ?? _toCoreModule(definition, folder, dir);
  _translated.set(definition, translated);
  return { ...extraExports(mod), ...(await translated) };
};
