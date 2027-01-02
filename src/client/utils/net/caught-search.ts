import { CAUGHT_SEARCH_HASH, CAUGHT_SEARCH_KEY } from "../../../shared/browser-store";
import { idbDel, idbGet } from "../storage/db";

export const takeCaughtSearch = async (): Promise<URLSearchParams | null> => {
  const { hash } = window.location;
  if (!hash.startsWith(CAUGHT_SEARCH_HASH)) return null;
  const key = `${CAUGHT_SEARCH_KEY}${hash.slice(CAUGHT_SEARCH_HASH.length)}`;
  const search = await idbGet<string>(key);
  if (search === null) return null;
  await idbDel(key);
  return new URLSearchParams(search);
};
