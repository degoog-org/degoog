import { Select } from "../../../../shared/ui/components/primitives/select";
import { ENGINE_ORIGIN_DISPLAY_VALUES } from "../../../../shared/engines/engine-origins";
import { SettingRow } from "../../shared/rows/setting-row";
import { INSTANCE_DEFAULT_VALUE } from "../toggles";

const t = window.scopedT("core");

export const EngineOriginSelect = (): JSX.Element => (
  <SettingRow
    label={t("settings-page.search-options.engine-origins")}
    desc={t("settings-page.search-options.engine-origins-desc")}
    forId="engine-origin-select"
  >
    <Select id="engine-origin-select" variant="settings">
      {[INSTANCE_DEFAULT_VALUE, ...ENGINE_ORIGIN_DISPLAY_VALUES].map((value) => (
        <option key={value || "instance-default"} value={value}>
          {t(`settings-page.search-options.engine-origins-${value || "instance-default"}`)}
        </option>
      ))}
    </Select>
  </SettingRow>
);
