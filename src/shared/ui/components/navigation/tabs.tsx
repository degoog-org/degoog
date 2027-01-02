import { PickTabs, type PickTabsProps } from "./pick-tabs";
import type { PageTabsProps } from "./tab-face";
import { TabHeadings } from "./tab-headings";
import { TabLinks } from "./tab-links";
import { TabPanels } from "./tab-panels";

interface Owner {
  nojs?: boolean;
}

export const Tabs = (
  props: PickTabsProps | PageTabsProps,
  owner?: Owner,
): JSX.Element => {
  if ("onSelect" in props) return <PickTabs {...props} />;
  if (props.tabs.some(({ href }) => href !== undefined))
    return <TabLinks {...props} />;
  return owner?.nojs ? <TabHeadings {...props} /> : <TabPanels {...props} />;
};
