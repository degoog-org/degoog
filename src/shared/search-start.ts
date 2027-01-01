export const SEARCH_START_EVENT = "degoog-search-start";

export interface SearchStart {
  query: string;
  type: string;
  replace: boolean;
}
