import { POST_METHOD_ENABLED } from "../../constants";
import {
  POST_SEARCH_COOKIE,
  POST_SEARCH_OFF,
  POST_SEARCH_ON,
} from "../../../shared/settings/post-search";
import { idbGetOrThrow } from "../storage/db";
import { writePreferenceCookie } from "../storage/preference-cookie";

const _savedChoice = async (): Promise<string> => {
  const saved = await idbGetOrThrow<unknown>(POST_METHOD_ENABLED);
  if (typeof saved !== "boolean") return "";
  return saved ? POST_SEARCH_ON : POST_SEARCH_OFF;
};

export async function syncPostCookie(): Promise<void> {
  try {
    writePreferenceCookie(POST_SEARCH_COOKIE, await _savedChoice());
  } catch (err) {
    console.warn("[post-search] could not sync the preference", err);
  }
}
