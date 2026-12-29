import { FilterSearch } from "./filter-search";
import { FilterToggle } from "./filter-toggle";

export interface FilterBarSearch {
  id: string;
  placeholder: string;
  clearLabel: string;
  value: string;
  onInput: (value: string) => void;
  onClear: () => void;
}

export interface FilterBarSelects {
  id: string;
  label: string;
  active: number;
  open: boolean;
  onToggle: () => void;
  content: JSX.Element;
}

export const FilterBar = ({
  search,
  selects,
  tabs,
  summary,
}: {
  search: FilterBarSearch;
  selects: FilterBarSelects;
  tabs: JSX.Element;
  summary: JSX.Element | null;
}): JSX.Element => (
  <div class="filter-bar-wrap">
    <div class={selects.open ? "filter-bar filter-bar--open" : "filter-bar"}>
      <div class="filter-bar-top">
        <FilterSearch {...search} />
        <FilterToggle
          label={selects.label}
          active={selects.active}
          open={selects.open}
          controls={selects.id}
          onToggle={selects.onToggle}
        />
        <div class="filter-selects" id={selects.id}>
          {selects.content}
        </div>
      </div>
      {tabs}
      {summary}
    </div>
  </div>
);
