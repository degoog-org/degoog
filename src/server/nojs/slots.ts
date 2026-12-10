import { proxyHtmlImages } from "../utils/net/proxy-sign";
import {
  GLANCE_CONTAINER_ID,
  type ScoredResult,
  SLOT_CONTAINER_IDS,
  type SlotPanel,
  SlotPanelPosition,
} from "../../shared/search-types";
import { collectSlotPanels } from "../extensions/slots/run";
import { renderHtml } from "../../shared/ui/tribute/html";
import { FullWidthSlotPanel } from "../../shared/ui/components/search/full-width-slot-panel";
import {
  DEFAULT_SLOT_GRID,
  SlotPanel as SlotPanelView,
} from "../../shared/ui/components/search/slot-panel";

export const NOJS_SLOT_CONTAINER_IDS: Readonly<Record<string, string>> = {
  ...SLOT_CONTAINER_IDS,
  [SlotPanelPosition.AtAGlance]: GLANCE_CONTAINER_ID,
};

interface NojsSlotRender {
  byContainer: Record<string, string>;
  knowledgePanels: SlotPanel[];
}

const _renderPanel = (panel: SlotPanel): string => {
  if (panel.position === SlotPanelPosition.AtAGlance) return panel.html;
  if (panel.position === SlotPanelPosition.FullWidthAboveResults) {
    return renderHtml(FullWidthSlotPanel({ id: panel.id, html: panel.html }));
  }
  return renderHtml(
    SlotPanelView({
      id: panel.id,
      title: panel.title,
      html: panel.html,
      grid: panel.gridSize ?? DEFAULT_SLOT_GRID,
    }),
  );
};

export const renderNojsSlots = async (
  query: string,
  clientIp: string | undefined,
  results: ScoredResult[],
  locale: string,
  searchType: string,
  authenticated: boolean,
): Promise<NojsSlotRender> => {
  const input = { query, clientIp, locale, searchType, nojs: true, authenticated };
  const batches = await Promise.all([
    collectSlotPanels(input),
    collectSlotPanels({ ...input, results }),
  ]);
  const panels = batches
    .flat()
    .sort((a, b) => a.order - b.order)
    .map((panel) => ({ ...panel, html: proxyHtmlImages(panel.html) }));

  const byContainer: Record<string, string> = {};
  const knowledgePanels: SlotPanel[] = [];

  for (const panel of panels) {
    if (panel.position === SlotPanelPosition.KnowledgePanel) {
      knowledgePanels.push(panel);
      continue;
    }
    const container = NOJS_SLOT_CONTAINER_IDS[panel.position];
    if (!container) continue;
    byContainer[container] =
      (byContainer[container] ?? "") + _renderPanel(panel);
  }

  return { byContainer, knowledgePanels };
};
