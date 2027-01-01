import { Button } from "../../../../shared/ui/components/primitives/button";
import type { Child } from "../../../../shared/ui/tribute/types";

export const FilterSummary = ({
  clearLabel,
  onClear,
  children,
}: {
  clearLabel: string;
  onClear: () => void;
  children?: Child;
}): JSX.Element => (
  <div class="filter-summary">
    <span class="filter-summary-text">{children}</span>
    <Button type="button" variant="linkish" onClick={onClear}>
      {clearLabel}
    </Button>
  </div>
);
