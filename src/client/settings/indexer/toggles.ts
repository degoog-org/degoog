import { getBase } from "../../utils/net/base-url";
import { authHeaders } from "../../utils/net/request";
import { getStoredToken } from "../../utils/settings/settings-token";
import { saveField } from "../../utils/settings/settings-api";
import {
  bindFieldSaveBtn,
  createFieldSaveBtn,
  markFieldDirty,
  placeFieldSaveBtn,
} from "../shared/field-save";
import { flashError } from "../shared/flash-msg";
import { setIndexerNavVisible } from "./nav";
import { markOversized, oversizedMap } from "../shared/oversized";
import { tr } from "./i18n";

const _persistField = (key: string, value: string): Promise<boolean> =>
  saveField(key, value, getStoredToken);

function _clampToBounds(field: HTMLInputElement | HTMLTextAreaElement): void {
  if (!(field instanceof HTMLInputElement) || field.type !== "number" || field.value === "") return;
  const n = Number(field.value);
  if (!Number.isFinite(n)) return;
  const min = field.min === "" ? -Infinity : Number(field.min);
  const max = field.max === "" ? Infinity : Number(field.max);
  field.value = String(Math.min(max, Math.max(min, Math.trunc(n))));
}

export const wireToggles = async (
  refreshStats: () => Promise<void>,
): Promise<(isEnabled: boolean) => void> => {
  const res = await fetch(`${getBase()}/api/settings/general`, {
    headers: authHeaders(getStoredToken),
  });
  const settings = res.ok ? ((await res.json()) as Record<string, unknown>) : {};
  const enabled = settings.degoogIndexerEnabled === true || settings.degoogIndexerEnabled === "true";

  const filtersWrap = document.getElementById("indexer-filters-wrap");
  const storageWrap = document.getElementById("indexer-storage-wrap");
  const faviconWrap = document.getElementById("indexer-favicon-store-wrap");
  const statsWrap = document.getElementById("indexer-stats-wrap");
  const disabledNote = document.getElementById("indexer-disabled-note");
  const pruneEl = document.getElementById("indexer-prune-enabled") as HTMLInputElement | null;
  const fuzzyEl = document.getElementById("indexer-fuzzy-enabled") as HTMLInputElement | null;
  const maxPerSearchEl = document.getElementById("indexer-max-per-search") as HTMLInputElement | null;
  const maxUrlsEl = document.getElementById("indexer-max-urls") as HTMLInputElement | null;
  const maxHitsEl = document.getElementById("indexer-max-hits") as HTMLInputElement | null;
  const maxAgeDaysEl = document.getElementById("indexer-max-age-days") as HTMLInputElement | null;
  const queryLimitEl = document.getElementById("indexer-query-limit") as HTMLInputElement | null;
  const searchWorkersEl = document.getElementById("indexer-search-workers") as HTMLInputElement | null;
  const rankingWindowEl = document.getElementById("indexer-ranking-window") as HTMLInputElement | null;
  const domainAllowEl = document.getElementById("indexer-domain-allowlist") as HTMLTextAreaElement | null;
  const domainBlockEl = document.getElementById("indexer-domain-blocklist") as HTMLTextAreaElement | null;
  const wordBlockEl = document.getElementById("indexer-word-blocklist") as HTMLTextAreaElement | null;
  const faviconMaxAgeEl = document.getElementById("indexer-favicon-store-max-age-days") as HTMLInputElement | null;

  const str = (key: string, fallback: string): string => {
    const v = settings[key];
    return typeof v === "string" ? v : typeof v === "number" ? String(v) : fallback;
  };
  const bool = (key: string, fallback: boolean): boolean => {
    const v = settings[key];
    if (v === true || v === "true") return true;
    if (v === false || v === "false") return false;
    return fallback;
  };

  const applyVisibility = (isEnabled: boolean): void => {
    setIndexerNavVisible(isEnabled);
    if (filtersWrap) filtersWrap.hidden = !isEnabled;
    if (storageWrap) storageWrap.hidden = !isEnabled;
    if (faviconWrap) faviconWrap.hidden = !isEnabled;
    if (statsWrap) statsWrap.hidden = !isEnabled;
    if (disabledNote) disabledNote.hidden = isEnabled;
    for (const wrap of [filtersWrap, storageWrap, faviconWrap]) {
      wrap?.classList.toggle("degoog-fieldset--disabled", !isEnabled);
    }
    const disable = !isEnabled;
    for (const el of [
      pruneEl,
      fuzzyEl,
      maxPerSearchEl,
      maxUrlsEl,
      maxHitsEl,
      maxAgeDaysEl,
      queryLimitEl,
      searchWorkersEl,
      rankingWindowEl,
      domainAllowEl,
      domainBlockEl,
      wordBlockEl,
      faviconMaxAgeEl,
    ]) {
      if (el) el.disabled = disable;
    }
  };

  if (pruneEl) pruneEl.checked = bool("degoogIndexerPruneEnabled", true);
  if (fuzzyEl) fuzzyEl.checked = bool("degoogIndexerFuzzyEnabled", true);
  if (maxPerSearchEl) maxPerSearchEl.value = str("degoogIndexerMaxPerSearch", "30");
  if (maxUrlsEl) maxUrlsEl.value = str("degoogIndexerMaxUrls", "0");
  if (maxHitsEl) maxHitsEl.value = str("degoogIndexerMaxHits", "0");
  if (maxAgeDaysEl) maxAgeDaysEl.value = str("degoogIndexerMaxAgeDays", "0");
  if (queryLimitEl) queryLimitEl.value = str("degoogIndexerQueryLimit", "100");
  if (searchWorkersEl) searchWorkersEl.value = str("degoogIndexerSearchWorkers", "4");
  if (rankingWindowEl) rankingWindowEl.value = str("degoogIndexerRankingWindow", "20");
  if (faviconMaxAgeEl) faviconMaxAgeEl.value = str("degoogFaviconStoreMaxAgeDays", "30");
  const oversized = oversizedMap(settings);

  const setListField = (
    el: HTMLTextAreaElement | null,
    key: string,
  ): void => {
    if (!el) return;
    const info = oversized[key];
    if (info) markOversized(el, info, (vars) => tr("oversized", vars));
    else el.value = str(key, "");
  };

  setListField(domainAllowEl, "degoogIndexerDomainAllowlist");
  setListField(domainBlockEl, "degoogIndexerDomainBlocklist");
  setListField(wordBlockEl, "degoogIndexerWordBlocklist");
  applyVisibility(enabled);
  if (enabled) await refreshStats();

  type FieldSpec = [HTMLInputElement | HTMLTextAreaElement | null, string, string];
  const fieldSpecs: FieldSpec[] = [
    [domainAllowEl, "degoogIndexerDomainAllowlist", ""],
    [domainBlockEl, "degoogIndexerDomainBlocklist", ""],
    [wordBlockEl, "degoogIndexerWordBlocklist", ""],
    [maxPerSearchEl, "degoogIndexerMaxPerSearch", "30"],
    [maxUrlsEl, "degoogIndexerMaxUrls", "0"],
    [maxHitsEl, "degoogIndexerMaxHits", "0"],
    [maxAgeDaysEl, "degoogIndexerMaxAgeDays", "0"],
    [queryLimitEl, "degoogIndexerQueryLimit", "100"],
    [searchWorkersEl, "degoogIndexerSearchWorkers", "4"],
    [rankingWindowEl, "degoogIndexerRankingWindow", "20"],
    [faviconMaxAgeEl, "degoogFaviconStoreMaxAgeDays", "30"],
  ];

  for (const [field, key, fallback] of fieldSpecs) {
    if (!field || oversized[key]) continue;
    const btn = createFieldSaveBtn();
    placeFieldSaveBtn(field, btn);
    field.addEventListener("input", () => markFieldDirty(btn));
    bindFieldSaveBtn(btn, () => {
      _clampToBounds(field);
      return _persistField(key, field.value || fallback);
    });
  }

  const wireToggle = (
    checkEl: HTMLInputElement | null,
    key: string,
  ): void => {
    let revision = 0;
    let queue: Promise<void> = Promise.resolve();
    checkEl?.addEventListener("change", () => {
      const sent = checkEl.checked;
      const current = ++revision;
      queue = queue.then(async () => {
        if (await _persistField(key, String(sent))) return;
        if (current === revision) checkEl.checked = !sent;
        flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
      });
    });
  };

  wireToggle(pruneEl, "degoogIndexerPruneEnabled");
  wireToggle(fuzzyEl, "degoogIndexerFuzzyEnabled");

  return applyVisibility;
};
