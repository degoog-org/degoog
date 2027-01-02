import { SidebarAccordion } from "../../../../shared/ui/components/layout/sidebar-accordion";
import { raw } from "../../../../shared/ui/tribute/rawdogit";
import { PanelTemplate, themedPanel } from "../../../utils/dom/themed-panel";
import { RelatedSearchLink } from "./related-search-link";

const t = window.scopedT("themes/degoog");

export const RelatedSearches = ({ terms }: { terms: string[] }): JSX.Element => {
  const title = t("search-templates.sidebar.people-also-search");
  const themed = themedPanel(
    PanelTemplate.Related,
    { title, terms: terms.map((term) => ({ term })) },
    "related-searches-panel",
  );
  if (themed) return <>{raw(themed.outerHTML)}</>;
  return (
    <SidebarAccordion title={title}>
      {terms.map((term) => (
        <RelatedSearchLink term={term} />
      ))}
    </SidebarAccordion>
  );
};
