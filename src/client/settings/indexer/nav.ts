import { setNavTabVisible } from "../shared/nav-visibility";

export function setIndexerNavVisible(visible: boolean): void {
  setNavTabVisible("indexer", visible);
}
