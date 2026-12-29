import { INSTANCE_LANGUAGE_NAMES } from "../../../shared/settings/instance-language";
import type { LanguageCoverage } from "../../../shared/settings/language-coverage";

declare global {
  const __LANGUAGE_COVERAGE__: LanguageCoverage | undefined;
}

const FIRST_STRONG_ISOLATE = "\u2068";
const POP_ISOLATE = "\u2069";
const COVERAGE: LanguageCoverage =
  typeof __LANGUAGE_COVERAGE__ === "undefined" ? {} : __LANGUAGE_COVERAGE__;

const _label = (code: string, name: string): string => {
  const percent = COVERAGE[code];
  if (percent === undefined) return name;
  return `${FIRST_STRONG_ISOLATE}${name}${POP_ISOLATE} (${percent}%)`;
};

export const LanguageOptions = (): JSX.Element => (
  <>
    {Object.entries(INSTANCE_LANGUAGE_NAMES).map(([code, name]) => (
      <option key={code} value={code} lang={code}>{_label(code, name)}</option>
    ))}
  </>
);
