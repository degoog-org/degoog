import {
  SEARCH_START_EVENT,
  type SearchStart,
} from "../../../shared/search-start";
import { state } from "../../state";

export const isSearchTaken = (query: string, type: string): boolean => {
  const event = new CustomEvent<SearchStart>(SEARCH_START_EVENT, {
    cancelable: true,
    detail: { query: query.trim(), type, replace: state.isInitialLoad },
  });
  const isTaken = !window.dispatchEvent(event);
  if (isTaken) state.isInitialLoad = false;
  return isTaken;
};
