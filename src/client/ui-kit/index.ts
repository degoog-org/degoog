import { isPhoneLayout } from "../modules/layout/regions";
import { each } from "./each";
import { fadeEdges } from "./fade-edges";
import { fitPlaceholder, textFits } from "./fit-text";
import { keepOnScreen } from "./keep-on-screen";
import { trackKeyboard } from "./keyboard";
import { packGrid } from "./pack";
import { reveal } from "./reveal";

const _kit = {
  each,
  fadeEdges,
  fitPlaceholder,
  isPhone: isPhoneLayout,
  keepOnScreen,
  packGrid,
  reveal,
  textFits,
  trackKeyboard,
};

export type UiKit = typeof _kit;

export function exposeUiKit(): void {
  window.degoog = { ...(window.degoog ?? {}), ui: _kit };
}
