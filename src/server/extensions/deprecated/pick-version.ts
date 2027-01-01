import type { MiddlewareHandler } from "hono";
import { pickTheme } from "../themes/page-view";
import { onSide } from "./side";

/** @deprecated old extension system */
export const pickVersion: MiddlewareHandler = async (c, next) => {
  const theme = await pickTheme(c);
  return onSide(theme && !theme.manifest.toolkit ? "old" : "new", next);
};
