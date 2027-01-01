import { Input } from "../../../../shared/ui/components/primitives/input";
import { Icon } from "../../../../shared/ui/components/primitives/icon";

export const FilterSearch = ({
  id,
  placeholder,
  clearLabel,
  value,
  onInput,
  onClear,
}: {
  id: string;
  placeholder: string;
  clearLabel: string;
  value: string;
  onInput: (value: string) => void;
  onClear: () => void;
}): JSX.Element => (
  <label class="filter-search">
    <Icon name="fa-solid fa-magnifying-glass" hidden={true} />
    <Input
      type="search"
      variant="settings"
      id={id}
      placeholder={placeholder}
      autocomplete="off"
      spellcheck="false"
      aria-label={placeholder}
      value={value}
      onInput={(event) => onInput((event.currentTarget as HTMLInputElement).value)}
      onKeyDown={(event) => {
        if ((event as KeyboardEvent).key !== "Escape" || !value) return;
        event.stopPropagation();
        onClear();
      }}
    />
    <button
      type="button"
      class="filter-search-clear"
      aria-label={clearLabel}
      hidden={!value}
      onClick={onClear}
    >
      <Icon name="fa-solid fa-xmark" hidden={true} />
    </button>
  </label>
);
