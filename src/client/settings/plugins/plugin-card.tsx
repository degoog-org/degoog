import { raw } from "../../../shared/ui/tribute/rawdogit";
import { Badge } from "../../../shared/ui/components/primitives/badge";
import { DragHandle } from "../../../shared/ui/components/extensions/drag-handle";
import { ExtCard } from "../../../shared/ui/components/extensions/ext-card";
import { ExtCardDesc } from "../../../shared/ui/components/extensions/ext-card-desc";
import { ExtCardName } from "../../../shared/ui/components/extensions/ext-card-name";
import { Switch } from "../../../shared/ui/components/primitives/switch";
import { ExposureBadge } from "./exposure-badge";
import {
  extCardBadgeNode,
  extCardConfigureNode,
  extCardRestartWarningNode,
  extCardVersionWarningNode,
} from "../shared/ext-card";
import { ExtBadge } from "../shared/ext-badge";
import { extToggleHandler } from "../shared/ext-toggle";
import { openModal } from "../../modules/modals/settings-modal/modal";
import type { ExtensionMeta } from "../../types/extension";
import { renderMdInline } from "../../utils/dom/md";

const t = window.scopedT("core");

const _canDisable = (plugin: ExtensionMeta): boolean =>
  plugin.configurable ||
  plugin.id.endsWith("-slot") ||
  (plugin.pluginType === "command" && plugin.source !== "builtin");

export const PluginCard = ({
  plugin,
  orderable,
  onSaved,
}: {
  plugin: ExtensionMeta;
  orderable: boolean;
  onSaved: (enabled: boolean) => void;
}): JSX.Element => {
  const isEnabled = plugin.settings["disabled"] !== "true";
  const toggleId = `plugin-toggle-${plugin.id}`;

  return (
    <ExtCard
      id={plugin.id}
      nameRow={[
        <ExposureBadge plugin={plugin} />,
        /** @deprecated old extension system */
        plugin.usesOldSystem ? <ExtBadge variant="old-system" /> : null,
        extCardRestartWarningNode(plugin),
        <ExtCardName
          htmlFor={toggleId}
          class="plugin-toggle-label"
          name={plugin.displayName}
        />,
        plugin.source === "builtin" ? (
          <Badge>{t("settings-page.extensions.builtin-badge")}</Badge>
        ) : null,
      ]}
      info={[
        plugin.description ? (
          <ExtCardDesc html={raw(renderMdInline(plugin.description))} />
        ) : null,
        extCardVersionWarningNode(plugin),
      ]}
      actions={[
        extCardBadgeNode(plugin),
        extCardConfigureNode(plugin, () => openModal(plugin)),
        _canDisable(plugin) ? (
          <Switch
            class="plugin-toggle-input"
            id={toggleId}
            data-id={plugin.id}
            checked={isEnabled}
            onChange={extToggleHandler(plugin.id, isEnabled, "plugin", onSaved)}
          />
        ) : null,
        orderable ? (
          <DragHandle label={t("settings-page.extensions.drag-to-reorder")} />
        ) : null,
      ]}
    />
  );
};
