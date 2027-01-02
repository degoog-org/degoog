import { RawDogIt } from "../../tribute/rawdogit";

export const SLOT_PANEL_CLASS =
  "results-slot-panel degoog-panel degoog-panel--slot degoog-panel--stack-item";
export const SLOT_TITLE_CLASS =
  "results-slot-panel-title degoog-panel--slot-title";
export const SLOT_BODY_CLASS =
  "results-slot-panel-body degoog-panel--slot-body degoog-panel--slot-body-padded";
export const DEFAULT_SLOT_GRID = 4;

export type SlotPanelVariant = "command";

export interface SlotPanelProps {
  id?: string;
  title?: string;
  html: string;
  grid?: number | null;
}

export const SlotPanel = ({
  id,
  title,
  html,
  grid,
  variant,
}: SlotPanelProps & { variant?: SlotPanelVariant }): JSX.Element => {
  const command = variant === "command";
  return (
    <div
      class={command ? `nojs-command ${SLOT_PANEL_CLASS}` : SLOT_PANEL_CLASS}
      data-slot={command ? null : id}
      data-command={command ? id : null}
      data-grid={grid}
    >
      {title ? <div class={SLOT_TITLE_CLASS}>{title}</div> : null}
      <div class={SLOT_BODY_CLASS}>
        <RawDogIt html={html} />
      </div>
    </div>
  );
};
