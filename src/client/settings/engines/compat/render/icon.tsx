import type { CompatCatalogItem } from "../../../../../shared/engines/compat-layers";
import { faviconHostname } from "../../../../../shared/utils/url";

export const CompatIcon = ({ item }: { item: CompatCatalogItem }): JSX.Element => {
  const letter = (item.name[0] ?? "?").toUpperCase();
  const host = faviconHostname(item.site ?? "");
  if (!host) {
    return (
      <span class="degoog-result--favicon result-favicon-fallback" aria-hidden="true">
        {letter}
      </span>
    );
  }
  return (
    <img
      class="degoog-result--favicon compat-favicon"
      alt=""
      loading="lazy"
      src={item.favicon || undefined}
      data-favicon-host={host}
      data-favicon-letter={letter}
    />
  );
};
