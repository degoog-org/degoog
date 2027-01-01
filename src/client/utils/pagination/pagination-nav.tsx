import { Icon } from "../../../shared/ui/components/primitives/icon";

const t = window.scopedT("themes/degoog");

export const PaginationNav = ({
  activePage,
  hasNext,
}: {
  activePage: number;
  hasNext: boolean;
}): JSX.Element => (
  <div class="pagination-pages pagination-pages--nav">
    {activePage > 1 ? (
      <a class="pagination-nav" data-page={activePage - 1} role="link" tabindex="0" data-press>
        <Icon name="fa-solid fa-chevron-left" />
        <span>{t("search-templates.pagination.previous")}</span>
      </a>
    ) : null}
    <span class="pagination-page-label">
      {t("search-templates.pagination.page", { page: String(activePage) })}
    </span>
    {hasNext ? (
      <a class="pagination-nav" data-page={activePage + 1} role="link" tabindex="0" data-press>
        <span>{t("search-templates.pagination.next")}</span>
        <Icon name="fa-solid fa-chevron-right" />
      </a>
    ) : null}
  </div>
);
