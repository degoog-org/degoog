import { POST_METHOD_ENABLED } from "../../constants";
import { state } from "../../state";
import { CAUGHT_SEARCH_HASH } from "../../../shared/browser-store";
import { idbGet } from "../storage/db";
import { getBase } from "./base-url";

const _carriesSearch = ({ search, hash }: Location): boolean =>
  new URLSearchParams(search).has("q") || hash.startsWith(CAUGHT_SEARCH_HASH);

export async function loadPostMethod(): Promise<void> {
  const enabled = await idbGet<boolean>(POST_METHOD_ENABLED);
  if (enabled !== null) state.postMethodEnabled = enabled;
}

export function hideSearchFromAddress(entry: unknown = history.state): void {
  if (!state.postMethodEnabled || !_carriesSearch(window.location)) return;
  history.replaceState(entry, "", `${getBase()}/search`);
}

export async function refreshPostMethod(): Promise<void> {
  await loadPostMethod();
  hideSearchFromAddress();
}
