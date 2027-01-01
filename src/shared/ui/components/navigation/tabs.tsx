import { Icon } from "../primitives/icon";
import type { Child, Props } from "../../tribute/types";

export type TabsVariant = "filter" | "views";

export interface Tab {
  value: string;
  label: Child;
  count: number;
  icon?: string;
  alert?: string;
}

export interface TabsProps {
  variant?: TabsVariant;
  id?: string;
  label: string;
  tabs: Tab[];
  value: string;
  onSelect: (value: string, focus: boolean) => void;
}

const LOOKS: Record<TabsVariant, { list: string; count: string }> = {
  filter: { list: "filter-tabs", count: "filter-tab-count" },
  views: { list: "store-views", count: "store-view-count" },
};

const _step = (
  event: KeyboardEvent,
  tabs: Tab[],
  value: string,
  onSelect: TabsProps["onSelect"],
): void => {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const enabled = tabs.filter((tab) => tab.count > 0 || tab.value === value);
  const index = enabled.findIndex((tab) => tab.value === value);
  const delta = event.key === "ArrowRight" ? 1 : -1;
  onSelect(enabled[(index + delta + enabled.length) % enabled.length].value, true);
};

const _tabAttributes = (variant: TabsVariant, tab: Tab, active: boolean): Props =>
  variant === "views"
    ? {
        class: active ? "store-view-btn active" : "store-view-btn",
        "data-view": tab.value,
        "aria-selected": String(active),
      }
    : {
        class: "filter-tab",
        "data-value": tab.value,
        "aria-selected": String(active),
        tabindex: active ? "0" : "-1",
        disabled: tab.count === 0 && !active,
      };

export const Tabs = ({ variant = "filter", id, label, tabs, value, onSelect }: TabsProps): JSX.Element => (
  <div class={LOOKS[variant].list} id={id} role="tablist" aria-label={label}>
    {tabs.map((tab) => (
      <button
        key={tab.value}
        type="button"
        role="tab"
        {..._tabAttributes(variant, tab, tab.value === value)}
        onClick={() => onSelect(tab.value, false)}
        onKeyDown={
          variant === "filter" ? (event) => _step(event as KeyboardEvent, tabs, value, onSelect) : undefined
        }
      >
        {tab.icon ? <Icon name={`fa-solid ${tab.icon} filter-tab-icon`} hidden={true} /> : null}
        {variant === "views" ? <span class="store-view-label">{tab.label}</span> : tab.label}
        <span class={LOOKS[variant].count}>{tab.count.toLocaleString()}</span>
        {tab.alert ? (
          <Icon name="fa-solid fa-circle-exclamation store-view-err" label={tab.alert} />
        ) : null}
      </button>
    ))}
  </div>
);
