import { ExtBadge, type ExtBadgeVariant } from "../shared/ext-badge";
import type { ExtensionMeta } from "../../types/extension";

const _variant = ({ isClientExposed }: ExtensionMeta): ExtBadgeVariant => {
  if (isClientExposed === true) return "proxy-exposed";
  return isClientExposed === false ? "proxy-safe" : "proxy-unknown";
};

export const ExposureBadge = ({
  plugin,
}: {
  plugin: ExtensionMeta;
}): JSX.Element => <ExtBadge variant={_variant(plugin)} />;
