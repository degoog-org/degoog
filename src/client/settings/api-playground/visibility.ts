import { setNavTabVisible } from "../shared/nav-visibility";

export const API_PLAYGROUND_TOGGLE = "api-playground-enabled";

export const API_PLAYGROUND_VISIBILITY_EVENT = "api-playground-visibility";

export function setApiPlaygroundVisible(visible: boolean): void {
  setNavTabVisible("api", visible);
  window.dispatchEvent(new CustomEvent(API_PLAYGROUND_VISIBILITY_EVENT, { detail: visible }));
}
