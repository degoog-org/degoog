import type { RequestMiddleware } from "../../types/extension";
import { logger } from "../../utils/logger";
import { hidingAddresses } from "./errors";
import { tellingFailure } from "./failed-part";
import type { ExtensionHome } from "./home";
import type { LoginToolkitContext, ToolkitSettingsLogin } from "./types";
import { warnOnce } from "./warn-once";

const ADDRESS = /^(?:https?:\/\/|\/)/i;

const _kind = (value: unknown): string =>
  value === null ? "null" : typeof value;

const _asking = <T>(
  home: ExtensionHome,
  name: string,
  ask: (request: Request, ctx: LoginToolkitContext) => unknown,
  read: (answer: unknown) => T,
  refused: T,
): ((request: Request, callbackUrl: string) => Promise<T | Response>) => {
  const run = tellingFailure(
    home.folder,
    name,
    "nobody can log in with it",
    hidingAddresses(async (request: Request, callbackUrl: string) => {
      await home.start();
      const answer = await ask(request, await home.context({ callbackUrl }));
      return answer instanceof Response ? answer : read(answer);
    }),
  );
  return (request, callbackUrl) =>
    run(request, callbackUrl).catch((err: unknown) => {
      logger.debug("extensions", `${home.folder}: ${name} failed`, err);
      return refused;
    });
};

const _readAddress =
  (folder: string) =>
  (answer: unknown): string | null => {
    if (typeof answer === "string" && ADDRESS.test(answer)) return answer;
    warnOnce(
      `${folder}: settingsLogin.url has to give back an address that starts with https:// or /, so nobody can log in with it`,
    );
    return null;
  };

const _readCheck =
  (folder: string) =>
  (answer: unknown): boolean => {
    if (typeof answer !== "boolean") {
      warnOnce(
        `${folder}: settingsLogin.check gave back ${_kind(answer)}. Only true lets somebody in`,
      );
    }
    return answer === true;
  };

export const toSettingsLogin = (
  home: ExtensionHome,
  part: ToolkitSettingsLogin,
): RequestMiddleware => ({
  name: home.definition.name,
  handle: () => Promise.resolve(null),
  login: {
    cardId: home.settingsId,
    url: _asking(
      home,
      "settingsLogin.url",
      (...given) => part.url(...given),
      _readAddress(home.folder),
      null,
    ),
    check: _asking(
      home,
      "settingsLogin.check",
      (...given) => part.check(...given),
      _readCheck(home.folder),
      false,
    ),
  },
});
