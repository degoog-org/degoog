import { state } from "../../state";
import { LEAKS_ALLOWED_COOKIE } from "../../../shared/leak-guard";
import { DEFAULT_SEARCH_TYPE } from "../../../shared/search-types";
import { POST_PAGE_KEY, POST_QUERY_KEY, POST_TYPE_KEY } from "../../constants";

function _keepPostSearch(): void {
  if (!state.postMethodEnabled || !state.currentQuery) return;
  try {
    sessionStorage.setItem(POST_QUERY_KEY, state.currentQuery);
    sessionStorage.setItem(POST_TYPE_KEY, state.currentType || DEFAULT_SEARCH_TYPE);
    sessionStorage.setItem(POST_PAGE_KEY, String(state.currentPage || 1));
  } catch (err) {
    console.debug("[leak-guard] could not keep the search across reload", err);
  }
}

export function allowLeaksForSession(): void {
  document.cookie = `${LEAKS_ALLOWED_COOKIE}=1; path=/; samesite=strict`;
  _keepPostSearch();
  window.location.reload();
}
