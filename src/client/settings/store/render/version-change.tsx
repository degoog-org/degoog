import { Icon } from "../../../../shared/ui/components/primitives/icon";

export const VersionChange = ({ from, to }: { from: string; to: string }): JSX.Element => (
  <span class="store-ver">
    <span>{`v${from}`}</span>
    <Icon name="fa-solid fa-arrow-right" hidden={true} />
    <b>{`v${to}`}</b>
  </span>
);
