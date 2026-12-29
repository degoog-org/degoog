import type { IndexerStats } from "../../../shared/indexer";
import { saveField } from "../../utils/settings/settings-api";
import { getStoredToken } from "../../utils/settings/settings-token";
import { flashError } from "../shared/flash-msg";
import { tr } from "./i18n";

const WORTH_SHOWING = 1_000;

const _isOnHere = ({ isCompressed, isKeptByOthers }: IndexerStats): boolean => !!isCompressed && !isKeptByOthers;

const _progress = ({ totalUrls = 0, packedUrls = 0, isCompressed }: IndexerStats): string | null => {
  const left = isCompressed ? totalUrls - packedUrls : packedUrls;
  if (left < WORTH_SHOWING) return null;
  const percent = String(Math.floor(((totalUrls - left) / totalUrls) * 100));
  return tr(isCompressed ? "compress-progress" : "uncompress-progress", { percent });
};

export const renderCompression = (stats: IndexerStats): void => {
  const button = document.getElementById("indexer-compress-btn");
  const status = document.getElementById("indexer-compress-status");
  if (!button || !status) return;
  button.hidden = false;
  button.textContent = tr(_isOnHere(stats) ? "uncompress-btn" : "compress-btn");
  const progress = _progress(stats) ?? (stats.isKeptByOthers ? tr("compress-kept-by-others") : null);
  status.hidden = progress === null;
  status.textContent = progress ?? "";
};

export const wireCompression = (
  lastStats: () => IndexerStats | null,
  refreshStats: () => Promise<void>,
): void => {
  const button = document.getElementById("indexer-compress-btn") as HTMLButtonElement | null;
  button?.addEventListener("click", async () => {
    const stats = lastStats();
    if (!stats) return;
    button.disabled = true;
    const isSaved = await saveField("degoogIndexerCompressed", String(!_isOnHere(stats)), getStoredToken);
    if (isSaved) await refreshStats();
    else flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
    button.disabled = false;
  });
};
