import { freshId } from "../../../utils/fresh-id";
import {
  tabClass,
  TabFace,
  type PageTab,
  type PageTabsProps,
} from "./tab-face";

const _nameOf = ({ value, label }: PageTab): string =>
  value ?? (typeof label === "string" ? label : "");

export const TabPanels = ({
  label,
  tabs,
  value,
}: PageTabsProps): JSX.Element => {
  const id = freshId("tabs");
  const open = Math.max(
    0,
    tabs.findIndex((tab) => value !== undefined && tab.value === value),
  );
  const together = [value, ...tabs.map(_nameOf)].join("\n");
  return (
    <div>
      <div class="degoog-tabs" role="tablist" aria-label={label}>
        {tabs.map((tab, i) => (
          <button
            key={`${together}\n${i}`}
            type="button"
            role="tab"
            class={tabClass(i === open)}
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-${i}`}
            aria-selected={String(i === open)}
            tabindex={i === open ? "0" : "-1"}
          >
            <TabFace {...tab} />
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={`${together}\n${i}`}
          role="tabpanel"
          id={`${id}-${i}`}
          aria-labelledby={`${id}-tab-${i}`}
          hidden={i !== open}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
};
