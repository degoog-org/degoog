import { Switch } from "../../../../../shared/ui/components/primitives/switch";
import type { Child } from "../../../../../shared/ui/tribute/types";

export interface AdvancedSectionProps {
  label: string;
  expanded: boolean;
  children?: Child;
}

export const AdvancedSection = ({
  label,
  expanded,
  children,
}: AdvancedSectionProps): JSX.Element => (
  <div class="ext-advanced-section">
    <label class="ext-field-toggle-row ext-advanced-header">
      <span class="ext-field-label">{label}</span>
      <Switch class="ext-advanced-toggle" checked={expanded} />
    </label>
    <div class="ext-advanced-body" hidden={!expanded}>
      {children}
    </div>
  </div>
);
