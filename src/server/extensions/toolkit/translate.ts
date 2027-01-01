import { isDefined } from "./define";
import { openHome } from "./home";
import { noteLoaded } from "./news";
import {
  toCommand,
  toInterceptor,
  toPartless,
  toRoute,
  toSlot,
  toTab,
} from "./parts";
import { findProblem } from "./problems";
import { toSearchButtons } from "./search-buttons";
import { toSettingsLogin } from "./settings-login";
import type { ExtensionDefinition } from "./types";

type CoreModule = Record<string, unknown>;

const _translated = new WeakMap<ExtensionDefinition, Promise<CoreModule>>();

const _toCoreModule = async (
  definition: ExtensionDefinition,
  folder: string,
  dir: string,
): Promise<CoreModule> => {
  const home = await openHome(definition, folder, dir);
  const {
    command,
    slot,
    tab,
    interceptor,
    searchButtons,
    settingsLogin,
    routes,
  } = definition;
  noteLoaded(folder, definition);
  return {
    plugin: home.manifest,
    default: command && toCommand(home, command),
    slot: slot && toSlot(home, slot),
    tab: tab && toTab(home, tab),
    interceptor: interceptor && toInterceptor(home, interceptor),
    searchButtons:
      searchButtons && (await toSearchButtons(home, dir, searchButtons)),
    middleware: settingsLogin && toSettingsLogin(home, settingsLogin),
    partless:
      command || slot || tab || interceptor ? undefined : toPartless(home),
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
    throw new TypeError(
      "The file has to end with: export default extension({ ... })",
    );
  }
  const problem = findProblem(definition, mod);
  if (problem) throw new TypeError(problem);
  const translated =
    _translated.get(definition) ?? _toCoreModule(definition, folder, dir);
  _translated.set(definition, translated);
  return translated;
};
