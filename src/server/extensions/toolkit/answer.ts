import { isNode } from "../../../shared/ui/tribute/mark";
import { isRecord } from "../../../shared/utils/is-record";
import { logger } from "../../utils/logger";
import { isPart } from "../../../shared/ui/toolkit/part";
import { dropUnsafeLinks } from "../../../shared/ui/toolkit/safe-links";
import { toNode } from "./nodes";
import { privatePictures } from "./pictures";
import { print } from "./print";
import type { ToolkitContext, ToolkitResult } from "./types";
import { warnOnce } from "./warn-once";
import { withoutScripts } from "./without-scripts";

const RESULT_KEYS = [
  "html",
  "title",
  "results",
  "action",
  "totalPages",
  "searchType",
];
const LOOKS_LIKE_HTML = /<[a-z!/]/i;

export const isPlainObject = (
  value: unknown,
): value is Record<string, unknown> =>
  isRecord(value) && !isNode(value) && !isPart(value);

export const toAnswer = (value: unknown): ToolkitResult =>
  isPlainObject(value) && RESULT_KEYS.some((key) => key in value)
    ? value
    : { html: value };

export const toHtml = async (
  value: unknown,
  ctx: ToolkitContext & { nojs?: boolean },
): Promise<string> => {
  if (typeof value === "string" && LOOKS_LIKE_HTML.test(value)) {
    logger.warn(
      "extensions",
      `${ctx.pluginId} returned a string with HTML in it, so the tags show up as text. Return a component, or wrap the string in raw()`,
    );
  }
  const node = await toNode(value, ctx);
  dropUnsafeLinks([node], (text) => warnOnce(`${ctx.pluginId}: ${text}`));
  const html = privatePictures(print(node), ctx.pluginId);
  return ctx.nojs ? withoutScripts(html) : html;
};
