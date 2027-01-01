import { Icon } from "../../../shared/ui/components/primitives/icon";
import type { EventHandler } from "../../../shared/ui/tribute/types";

interface SearchImageChipProps {
  src: string;
  cropLabel: string;
  removeLabel: string;
  onCrop: EventHandler;
  onRemove: EventHandler;
}

export const SearchImageChip = ({
  src,
  cropLabel,
  removeLabel,
  onCrop,
  onRemove,
}: SearchImageChipProps): JSX.Element => (
  <span class="degoog-search-image-chip">
    <button
      type="button"
      class="degoog-search-image-chip-crop"
      title={cropLabel}
      aria-label={cropLabel}
      onClick={onCrop}
    >
      <img class="degoog-search-image-chip-img" src={src} alt="" />
      <span class="degoog-search-image-chip-crop-icon">
        <Icon name="fa-solid fa-crop-simple" />
      </span>
    </button>
    <button
      type="button"
      class="degoog-search-image-chip-remove"
      title={removeLabel}
      aria-label={removeLabel}
      onClick={onRemove}
    >
      <Icon name="fa-solid fa-xmark" />
    </button>
  </span>
);
