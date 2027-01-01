import { Icon } from "../../../shared/ui/components/primitives/icon";

export const FaviconMissing = ({ tip }: { tip: string }): JSX.Element => (
  <span
    class="result-favicon-missing degoog-result--favicon-missing"
    data-tooltip={tip}
    data-tooltip-start={true}
    aria-label={tip}
    role="img"
  >
    <Icon name="fa-solid fa-ghost" hidden={true} />
  </span>
);
