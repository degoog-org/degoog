import { TransText } from "../../../../../shared/ui/components/primitives/trans-text";
import type { Child } from "../../../../../shared/ui/tribute/types";
import { linkHref } from "../../../../../shared/utils/url";
import { CardActions } from "./card-actions";
import { CardDesc } from "./card-desc";
import { CardNotes } from "./card-notes";
import { CardSource } from "./card-source";
import { CardState } from "./card-state";
import { CardThumb } from "./card-thumb";
import { itemSubLabel } from "../labels";
import { st } from "../../format";
import type { StoreActions, StoreItem, StoreState } from "../../../../types/store-tab";

const _author = (item: StoreItem): JSX.Element | null => {
  const author = item.author;
  if (!author?.name) return null;
  const href = linkHref(author.url);
  return (
    <TransText
      text={st("by-author", { author: "{author}" })}
      slots={{
        author: href ? (
          <a class="store-card-author" href={href} target="_blank" rel="noopener noreferrer">
            {author.name}
          </a>
        ) : (
          author.name
        ),
      }}
    />
  );
};

const _meta = (item: StoreItem): Child[] => {
  if (item.orphaned || item.untracked) return [];
  const parts: Child[] = [itemSubLabel(item), _author(item)].filter(Boolean);
  return parts.flatMap((part, i) => (i === 0 ? [part] : [" ", part]));
};

export const ItemCard = ({
  item,
  state,
  actions,
}: {
  item: StoreItem;
  state: StoreState;
  actions: StoreActions;
}): JSX.Element => {
  const meta = _meta(item);
  return (
    <article class="store-card">
      <CardThumb item={item} actions={actions} />
      <div class="store-card-text">
        <h4 class="store-card-name">{item.name}</h4>
        {meta.length ? <p class="store-card-meta">{meta}</p> : null}
        <CardDesc item={item} state={state} actions={actions} />
        <CardNotes item={item} state={state} />
      </div>
      <div class="store-card-foot">
        <CardSource item={item} />
        <span class="store-actions">
          <CardState item={item} state={state} />
          <CardActions item={item} state={state} actions={actions} />
        </span>
      </div>
    </article>
  );
};
