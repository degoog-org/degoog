export const SEARCH_BAR_ACTION_EVENT = "search-bar-action";

export interface SearchBarActionClick {
  actionId: string;
  inputId: string;
  input: HTMLInputElement | null;
  button: HTMLButtonElement;
}

export const searchButtonId = (folder: string, id: string): string =>
  `${folder}-${id}`;
