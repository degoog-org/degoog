import { Switch } from "../../../../shared/ui/components/primitives/switch";
import type { Child } from "../../../../shared/ui/tribute/types";
import { SettingText } from "./setting-text";

export interface SettingSwitchRowProps {
  id: string;
  label: string;
  desc?: Child;
  main?: boolean;
  dep?: string;
  checked?: boolean;
}

export const SettingSwitchRow = ({ id, label, desc, main, dep, checked }: SettingSwitchRowProps): JSX.Element => (
  <label class={main ? "settings-row settings-row--switch settings-row--main" : "settings-row settings-row--switch"} data-dep={dep}>
    <SettingText label={label} desc={desc} />
    <Switch variant="row" id={id} class="settings-toggle" checked={checked === true} />
  </label>
);
