import { Select } from "../../../../shared/ui/components/primitives/select";

export interface FilterOption {
  value: string;
  label: string;
}

export const FilterSelect = ({
  label,
  options,
  value,
  isSet,
  onChange,
}: {
  label: string;
  options: FilterOption[];
  value: string;
  isSet: boolean;
  onChange: (value: string) => void;
}): JSX.Element => (
  <Select
    variant="filter"
    wrapClass={isSet ? "filter-select--set" : undefined}
    aria-label={label}
    onChange={(event) =>
      onChange((event.currentTarget as HTMLSelectElement).value)
    }
  >
    {options.map((option) => (
      <option
        key={option.value}
        value={option.value}
        selected={option.value === value}
      >
        {option.label}
      </option>
    ))}
  </Select>
);
