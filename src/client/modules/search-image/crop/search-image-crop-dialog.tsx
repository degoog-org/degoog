import { Button } from "../../../../shared/ui/components/primitives/button";
import { Icon } from "../../../../shared/ui/components/primitives/icon";
import type { EventHandler } from "../../../../shared/ui/tribute/types";

export const CROP_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

export type CropHandle = (typeof CROP_HANDLES)[number];

interface SearchImageCropDialogProps {
  src: string;
  title: string;
  hint: string;
  boxLabel: string;
  resetLabel: string;
  cancelLabel: string;
  searchLabel: string;
  onReset: EventHandler;
  onCancel: EventHandler;
  onSearch: EventHandler;
}

export const SearchImageCropDialog = ({
  src,
  title,
  hint,
  boxLabel,
  resetLabel,
  cancelLabel,
  searchLabel,
  onReset,
  onCancel,
  onSearch,
}: SearchImageCropDialogProps): JSX.Element => (
  <dialog
    class="degoog-search-image-crop"
    aria-labelledby="degoog-search-image-crop-title"
    aria-describedby="degoog-search-image-crop-hint"
  >
    <div class="degoog-search-image-crop-panel">
      <div class="degoog-search-image-crop-head">
        <h2 id="degoog-search-image-crop-title" class="degoog-search-image-crop-title">
          {title}
        </h2>
        <p id="degoog-search-image-crop-hint" class="degoog-search-image-crop-hint">
          {hint}
        </p>
      </div>
      <div class="degoog-search-image-crop-frame">
        <div class="degoog-search-image-crop-stage">
          <img class="degoog-search-image-crop-img" src={src} alt="" draggable="false" />
          <div
            class="degoog-search-image-crop-box"
            tabindex="0"
            role="group"
            aria-label={boxLabel}
            autofocus
          >
            <span class="degoog-search-image-crop-grid"></span>
            {CROP_HANDLES.map((handle) => (
              <span
                class={`degoog-search-image-crop-handle degoog-search-image-crop-handle--${handle}`}
                data-handle={handle}
              ></span>
            ))}
            <span class="degoog-search-image-crop-size" aria-hidden="true"></span>
          </div>
        </div>
      </div>
      <div class="degoog-search-image-crop-actions">
        <Button
          type="button"
          variant="bare"
          class="degoog-search-image-crop-reset"
          onClick={onReset}
        >
          <Icon name="fa-solid fa-rotate-left" />
          {resetLabel}
        </Button>
        <Button
          type="button"
          variant="bare-secondary"
          class="degoog-search-image-crop-cancel"
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="bare-primary"
          class="degoog-search-image-crop-search"
          onClick={onSearch}
        >
          <Icon name="fa-solid fa-magnifying-glass" />
          {searchLabel}
        </Button>
      </div>
    </div>
  </dialog>
);
