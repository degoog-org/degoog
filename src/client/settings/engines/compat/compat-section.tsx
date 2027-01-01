import { Button } from "../../../../shared/ui/components/primitives/button";
import { Section } from "../../../../shared/ui/components/layout/section";
import type { CompatLayerView } from "./compat-api";

const t = window.scopedT("core");

const COMPAT_NOTES = [
  "compat-note-native",
  "compat-note-upstream",
  "compat-note-updates",
  "compat-note-needs",
];

const _layerBtnId = (layer: CompatLayerView): string => `open-compat-${layer.id}`;

export const CompatSection = ({
  layers,
  onOpen,
}: {
  layers: CompatLayerView[];
  onOpen: (layer: CompatLayerView) => void;
}): JSX.Element => (
  <Section
    icon="fa-solid fa-flask"
    heading={t("settings-page.extensions.compat-heading")}
    badge={t("settings-page.extensions.compat-experimental")}
    desc={t("settings-page.extensions.compat-desc")}
  >
    <div class="compat-note">
      <ul class="compat-note-list">
        {COMPAT_NOTES.map((key) => (
          <li>{t(`settings-page.extensions.${key}`)}</li>
        ))}
      </ul>
    </div>
    <div class="settings-page-actions">
      {layers.map((layer) => (
        <Button variant="secondary" id={_layerBtnId(layer)} onClick={() => onOpen(layer)}>
          {t("settings-page.extensions.compat-open", { layer: layer.label })}
        </Button>
      ))}
    </div>
  </Section>
);
