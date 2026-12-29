import { FaIcon } from "./fa-icon";

export const VersionChange = ({ from, to }: { from: string; to: string }): JSX.Element => (
  <span class="store-ver">
    <span>{`v${from}`}</span>
    <FaIcon name="fa-arrow-right" />
    <b>{`v${to}`}</b>
  </span>
);
