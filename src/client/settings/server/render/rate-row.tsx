import { Input } from "../../../../shared/ui/components/primitives/input";
import { SettingRow } from "../../shared/rows/setting-row";

const t = window.scopedT("core");

export interface RateRowProps {
  label: string;
  maxId: string;
  windowId: string;
  maxPlaceholder: string;
  windowPlaceholder: string;
  dep: string;
}

export const RateRow = ({ label, maxId, windowId, maxPlaceholder, windowPlaceholder, dep }: RateRowProps): JSX.Element => (
  <SettingRow label={label} dep={dep}>
    <span class="settings-rate">
      <Input
        type="number"
        id={maxId}
        min={1}
        max={1000}
        placeholder={maxPlaceholder}
        aria-label={`${label}, ${t("settings-page.server.rate-limit-requests")}`}
      />
      <span class="settings-unit">
        {t("settings-page.server.rate-limit-per")}
      </span>
      <Input
        type="number"
        id={windowId}
        min={1}
        max={3600}
        placeholder={windowPlaceholder}
        unit={t("settings-page.server.unit-seconds")}
        aria-label={`${label}, ${t("settings-page.server.unit-seconds")}`}
      />
    </span>
  </SettingRow>
);
