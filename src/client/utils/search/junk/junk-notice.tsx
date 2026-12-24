import { NoResults } from "../../../../shared/ui/components/feedback/no-results";
import { TransText } from "../../../../shared/ui/components/primitives/trans-text";
import { NoticeButton } from "./notice-button";

const t = window.scopedT("themes/degoog");

export const JunkNotice = ({
  onShow,
  onMore,
}: {
  onShow: () => void;
  onMore?: () => void;
}): JSX.Element => {
  const slots = { show: "{show}", more: "{more}" };
  return (
    <NoResults>
      <TransText
        text={t(onMore ? "search-templates.junk-more-hidden" : "search-templates.junk-hidden", slots)}
        slots={{
          show: <NoticeButton label={t("search-templates.junk-show")} onClick={onShow} />,
          more: onMore && (
            <NoticeButton label={t("search-templates.load-more")} onClick={onMore} />
          ),
        }}
      />
    </NoResults>
  );
};
