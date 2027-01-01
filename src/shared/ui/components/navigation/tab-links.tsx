import { tabClass, TabFace, type PageTabsProps } from "./tab-face";

export const TabLinks = ({ label, tabs, value }: PageTabsProps): JSX.Element => (
  <nav class="degoog-tabs" aria-label={label}>
    {tabs.map((tab) => {
      const isOpen = value !== undefined && tab.value === value;
      return (
        <a class={tabClass(isOpen)} href={tab.href} aria-current={isOpen ? "page" : undefined}>
          <TabFace {...tab} />
        </a>
      );
    })}
  </nav>
);
