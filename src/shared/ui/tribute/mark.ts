import type { VNode } from "./types";

export const NODE: unique symbol = Symbol.for("degoog.node");

export const isNode = (value: unknown): value is VNode =>
  typeof value === "object" && value !== null && NODE in value;
