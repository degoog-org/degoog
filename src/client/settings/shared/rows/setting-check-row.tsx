import { Checkbox } from "../../../../shared/ui/components/primitives/checkbox";
import type { Child } from "../../../../shared/ui/tribute/types";
import { SettingText } from "./setting-text";

export interface SettingCheckRowProps {
  id: string;
  label: string;
  desc?: Child;
  checked?: boolean;
}

export const SettingCheckRow = ({ id, label, desc, checked }: SettingCheckRowProps): JSX.Element => (
  <label class="settings-row settings-row--check degoog-checkbox-wrap">
    <Checkbox variant="row" id={id} class="settings-toggle" checked={checked === true} />
    <SettingText label={label} desc={desc} />
  </label>
);
