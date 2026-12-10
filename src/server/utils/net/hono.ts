import { Context } from "hono";
import { BlankEnv, BlankInput } from "hono/types";
import { logger } from "../logger";
import { isRecord } from "../../../shared/utils/is-record";

export const readObjectBody = async <T extends object>(c: Context): Promise<T | null> => {
  try {
    const body = await c.req.json<unknown>();
    if (isRecord(body)) return body as T;
  } catch (err) {
    logger.debug("hono", "invalid JSON body", err);
  }
  return null;
};

export const getLocale = (
  c: Context<BlankEnv, "/", BlankInput>,
): string | undefined => {
  const override = process.env.DEGOOG_I18N?.trim();

  if (override) {
    logger.debug(
      "translation",
      `Locale forced by DEGOOG_I18N: "${override}"`,
      undefined,
    );
    return override;
  }

  return c.req.header("Accept-Language")?.split(",")[0].trim() || "en";
};
