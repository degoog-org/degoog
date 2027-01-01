import { Switch } from "../../../shared/ui/components/primitives/switch";
import type { ShortcutActionMeta } from "../../../shared/shortcuts";

const t = window.scopedT("core");

export const ShortcutToggle = ({
  action,
  onChange,
}: {
  action: ShortcutActionMeta;
  onChange: (event: Event) => void;
}): JSX.Element => (
  <Switch
    class="shortcut-toggle-input"
    data-action={action.id}
    checked={!action.disabled}
    aria-label={t("settings-page.shortcuts.enable-aria")}
    onChange={onChange}
  />
);
