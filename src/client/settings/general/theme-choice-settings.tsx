import { render } from "../../../shared/ui/tribute/dom";
import { INSTANCE_THEME } from "../../../shared/settings/theme-choice";
import { listThemeOptions, type ThemeOption } from "../../utils/app/theme-choice";
import { ThemeChoiceSelect } from "./fields/theme-choice-select";
import { THEME_CHOICE_HOST_ID, THEME_CHOICE_SELECT_ID } from "./toggles";

const _options = async (): Promise<ThemeOption[]> => {
  try {
    return await listThemeOptions();
  } catch (err) {
    console.warn("[settings] could not load the installed themes", err);
    return [];
  }
};

export const mountThemeChoice = async (): Promise<HTMLSelectElement | null> => {
  const host = document.getElementById(THEME_CHOICE_HOST_ID);
  if (!host) return null;
  const options = await _options();
  if (options.length < 2) return null;
  render(<ThemeChoiceSelect options={options} />, host);
  host.hidden = false;
  const select = document.getElementById(THEME_CHOICE_SELECT_ID) as HTMLSelectElement | null;
  if (select) select.value = options.find((option) => option.isActive)?.id ?? INSTANCE_THEME;
  return select;
};
