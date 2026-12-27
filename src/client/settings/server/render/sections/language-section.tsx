import {
  BROWSER_LANGUAGE,
  INSTANCE_LANGUAGE_NAMES,
  LANGUAGE_FORCED_GLOBAL,
} from "../../../../../shared/settings/instance-language";
import type { LanguageCoverage } from "../../../../../shared/settings/language-coverage";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";
import { SettingSelect } from "../../../shared/rows/setting-select";
import { ServerSection } from "../server-section";

declare global {
  interface Window {
    [LANGUAGE_FORCED_GLOBAL]?: boolean;
  }
  const __LANGUAGE_COVERAGE__: LanguageCoverage | undefined;
}

const FIRST_STRONG_ISOLATE = "\u2068";
const POP_ISOLATE = "\u2069";
const COVERAGE: LanguageCoverage =
  typeof __LANGUAGE_COVERAGE__ === "undefined" ? {} : __LANGUAGE_COVERAGE__;

const t = window.scopedT("core");

const _label = (code: string, name: string): string => {
  const percent = COVERAGE[code];
  if (percent === undefined) return name;
  return `${FIRST_STRONG_ISOLATE}${name}${POP_ISOLATE} (${percent}%)`;
};

export const LanguageSection = (): JSX.Element | null => {
  if (window[LANGUAGE_FORCED_GLOBAL]) return null;
  return (
    <ServerSection
      id="settings-section-language"
      heading="settings-page.server.instance-language-heading"
      icon="fa-solid fa-language"
      desc="settings-page.server.instance-language-desc"
    >
      <SettingGroup>
        <SettingRow
          label={t("settings-page.server.instance-language-label")}
          desc={t("settings-page.server.instance-language-reload")}
          forId="settings-instance-language"
        >
          <SettingSelect id="settings-instance-language">
            <option value={BROWSER_LANGUAGE}>{t("settings-page.server.instance-language-browser")}</option>
            {Object.entries(INSTANCE_LANGUAGE_NAMES).map(([code, name]) => (
              <option value={code} lang={code}>{_label(code, name)}</option>
            ))}
          </SettingSelect>
        </SettingRow>
      </SettingGroup>
    </ServerSection>
  );
};
