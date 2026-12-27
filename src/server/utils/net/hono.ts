import { Context } from "hono";
import { BlankEnv, BlankInput } from "hono/types";
import { logger } from "../logger";
import { asString } from "../settings/plugin-settings";
import { getInstanceSettings } from "../settings/server-settings";
import { isInstanceLanguage } from "../../../shared/settings/instance-language";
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

const _envLocale = (): string => process.env.DEGOOG_I18N?.trim() ?? "";

export const isLocaleForced = (): boolean => _envLocale() !== "";

export const getLocale = async (
  c: Context<BlankEnv, "/", BlankInput>,
): Promise<string> => {
  const override = _envLocale();

  if (override) {
    logger.debug(
      "translation",
      `Locale forced by DEGOOG_I18N: "${override}"`,
      undefined,
    );
    return override;
  }

  const chosen = asString((await getInstanceSettings()).instanceLanguage);
  if (isInstanceLanguage(chosen)) return chosen;

  return c.req.header("Accept-Language")?.split(",")[0].trim() || "en";
};
