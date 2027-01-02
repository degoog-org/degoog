import { Icon } from "../primitives/icon";
import type { Child, Props } from "../../tribute/types";

export type PickTabsVariant = "filter" | "views";

export interface PickTab {
  value: string;
  label: Child;
  count: number;
  icon?: string;
  alert?: string;
}

export interface PickTabsProps {
  variant?: PickTabsVariant;
  id?: string;
  label: string;
  tabs: PickTab[];
  value: string;
  onSelect: (value: string, focus: boolean) => void;
}

const LOOKS: Record<PickTabsVariant, { list: string; count: string }> = {
  filter: { list: "filter-tabs", count: "filter-tab-count" },
  views: { list: "store-views", count: "store-view-count" },
};

const _isOff = (
  variant: PickTabsVariant,
  tab: PickTab,
  active: boolean,
): boolean => variant === "filter" && tab.count === 0 && !active;

const _step = (
  event: KeyboardEvent,
  variant: PickTabsVariant,
  tabs: PickTab[],
  value: string,
  onSelect: PickTabsProps["onSelect"],
): void => {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const enabled = tabs.filter(
    (tab) => !_isOff(variant, tab, tab.value === value),
  );
  const index = enabled.findIndex((tab) => tab.value === value);
  const delta = event.key === "ArrowRight" ? 1 : -1;
  onSelect(
    enabled[(index + delta + enabled.length) % enabled.length].value,
    true,
  );
};

const _tabAttributes = (
  variant: PickTabsVariant,
  tab: PickTab,
  active: boolean,
): Props =>
  variant === "views"
    ? {
        class: active ? "store-view-btn active" : "store-view-btn",
        "data-view": tab.value,
        "aria-selected": String(active),
        tabindex: active ? "0" : "-1",
      }
    : {
        class: "filter-tab",
        "data-value": tab.value,
        "aria-selected": String(active),
        tabindex: active ? "0" : "-1",
        disabled: _isOff(variant, tab, active),
      };

export const PickTabs = ({
  variant = "filter",
  id,
  label,
  tabs,
  value,
  onSelect,
}: PickTabsProps): JSX.Element => (
  <div class={LOOKS[variant].list} id={id} role="tablist" aria-label={label}>
    {tabs.map((tab) => (
      <button
        key={tab.value}
        type="button"
        role="tab"
        {..._tabAttributes(variant, tab, tab.value === value)}
        onClick={() => onSelect(tab.value, false)}
        onKeyDown={(event) =>
          _step(event as KeyboardEvent, variant, tabs, value, onSelect)
        }
      >
        {tab.icon ? (
          <Icon name={`fa-solid ${tab.icon} filter-tab-icon`} hidden={true} />
        ) : null}
        {variant === "views" ? (
          <span class="store-view-label">{tab.label}</span>
        ) : (
          tab.label
        )}
        <span class={LOOKS[variant].count}>{tab.count.toLocaleString()}</span>
        {tab.alert ? (
          <Icon
            name="fa-solid fa-circle-exclamation store-view-err"
            label={tab.alert}
          />
        ) : null}
      </button>
    ))}
  </div>
);
