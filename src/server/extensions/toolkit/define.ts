import type { ExtensionDefinition } from "./types";

const _defined = new WeakSet<object>();

export const extension = <T extends ExtensionDefinition>(definition: T): T => {
  _defined.add(definition);
  return definition;
};

export const isDefined = (value: unknown): value is ExtensionDefinition =>
  typeof value === "object" && value !== null && _defined.has(value);
