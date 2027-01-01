import { logger } from "../../utils/logger";
import type { ExtensionDefinition } from "./types";

const _unread = new Map<string, ExtensionDefinition>();
const _taken = new Map<string, string>();

export function noteLoaded(
  folder: string,
  definition: ExtensionDefinition,
): void {
  _unread.set(folder, definition);
}

export function noteTrigger(folder: string): void {
  _taken.delete(folder);
}

export function noteTaken(
  folder: string,
  trigger: string,
  owner?: string,
): void {
  const problem = `${folder} has no command, because "${trigger}" belongs to ${owner}. Pick another trigger`;
  if (_taken.get(folder) === problem) return;
  _taken.set(folder, problem);
  logger.warn("extensions", problem);
}

const _partsOf = (folder: string, definition: ExtensionDefinition): string => {
  const {
    command,
    slot,
    tab,
    interceptor,
    searchButtons,
    settingsLogin,
    routes = [],
  } = definition;
  const parts = [
    command && !_taken.has(folder) && `!${command.trigger}`,
    slot && "slot",
    tab && "tab",
    interceptor && "interceptor",
    searchButtons && "search buttons",
    settingsLogin && "login for Settings",
    routes.length > 0 && `routes: ${routes.length}`,
  ];
  return parts.filter(Boolean).join(", ");
};

export function tellLoaded(): void {
  for (const [folder, definition] of _unread) {
    const parts = _partsOf(folder, definition);
    if (parts) logger.info("extensions", `Loaded ${folder} (${parts})`);
  }
  _unread.clear();
}
