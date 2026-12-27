import { HelpTabButton } from "./tab-button";
import type { HelpRowCommand } from "./row";

export interface HelpTabButtonsProps {
  categories: string[];
  groups: Record<string, HelpRowCommand[]>;
  categoryLabel: (category: string) => string;
}

export const HelpTabButtons = ({
  categories,
  groups,
  categoryLabel,
}: HelpTabButtonsProps): JSX.Element => (
  <>
    {categories.map((category, index) => (
      <HelpTabButton
        category={category}
        label={categoryLabel(category)}
        count={groups[category].length}
        active={index === 0}
      />
    ))}
  </>
);
