import { TabFace, type PageTabsProps } from "./tab-face";

export const TabHeadings = ({ tabs }: PageTabsProps): JSX.Element => (
  <>
    {tabs.map((tab) => (
      <section class="degoog-tab-section">
        <h3>
          <TabFace {...tab} />
        </h3>
        {tab.content}
      </section>
    ))}
  </>
);
