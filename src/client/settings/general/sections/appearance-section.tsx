import { EngineOriginSelect } from "../fields/engine-origin-select";
import { LanguageSelect } from "../fields/language-select";
import { PrefChecks } from "../fields/pref-checks";
import { ThemeSelect } from "../fields/theme-select";
import { GeneralCard } from "../general-card";
import { APPEARANCE_CHECKS, THEME_CHOICE_HOST_ID } from "../toggles";

export const AppearanceSection = ({ descKey }: { descKey?: string }): JSX.Element => (
  <GeneralCard
    icon="fa-solid fa-palette"
    headingKey="settings-page.appearance.heading"
    descKey={descKey}
  >
    <div id={THEME_CHOICE_HOST_ID} hidden />
    <ThemeSelect />
    <LanguageSelect />
    <EngineOriginSelect />
    <PrefChecks checks={APPEARANCE_CHECKS} />
  </GeneralCard>
);
