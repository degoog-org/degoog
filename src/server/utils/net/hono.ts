import { Context } from "hono";
import { getCookie } from "hono/cookie";
import { BlankEnv, BlankInput } from "hono/types";
import { logger } from "../logger";
import { getInstanceSettings } from "../settings/server-settings";
import { LANGUAGE_COOKIE, isInstanceLanguage } from "../../../shared/settings/instance-language";
import { isRecord } from "../../../shared/utils/is-record";
import { toLanguageTag } from "../../../shared/utils/language-tag";

export const readObjectBody = async <T extends object>(c: Context): Promise<T | null> => {
  try {
    const body = await c.req.json<unknown>();
    if (isRecord(body)) return body as T;
  } catch (err) {
    logger.debug("hono", "invalid JSON body", err);
  }
  return null;
};

export const getLocale = async (
  c: Context<BlankEnv, "/", BlankInput>,
): Promise<string> => {
  const picked = getCookie(c, LANGUAGE_COOKIE);
  if (isInstanceLanguage(picked)) return picked;

  const chosen = (await getInstanceSettings()).instanceLanguage;
  if (isInstanceLanguage(chosen)) return chosen;

  return (
    toLanguageTag(process.env.DEGOOG_I18N) ??
    toLanguageTag(c.req.header("Accept-Language")) ??
    "en"
  );
};
