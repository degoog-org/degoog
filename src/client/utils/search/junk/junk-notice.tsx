import { NoResults } from "../../../../shared/ui/components/feedback/no-results";
import { TransText } from "../../../../shared/ui/components/primitives/trans-text";

const t = window.scopedT("themes/degoog");

export const JunkNotice = ({ onShow }: { onShow: () => void }): JSX.Element => (
  <NoResults>
    <TransText
      text={t("search-templates.junk-hidden", { show: "{show}" })}
      slots={{
        show: (
          <button type="button" class="degoog-link-btn" onClick={onShow}>
            {t("search-templates.junk-show")}
          </button>
        ),
      }}
    />
  </NoResults>
);
