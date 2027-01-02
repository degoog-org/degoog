import { asBoolean, asString } from "../../utils/settings/plugin-settings";
import { numberSetting } from "../../utils/settings/settings-schema";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { readIndexerLists } from "./lists";
import type { IndexerConfig } from "../types/config";

let _cache: { settings: object; lists: object; cfg: IndexerConfig } | null = null;

const parseLines = (raw: string | undefined): string[] =>
  (raw ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);

const parseDomains = (raw: string | undefined): Set<string> => {
  const set = new Set<string>();
  for (const line of parseLines(raw)) {
    set.add(line.replace(/^https?:\/\//, "").replace(/[/:?#].*$/, ""));
  }
  return set;
};

export const getIndexerConfig = async (): Promise<IndexerConfig> => {
  const s = await getInstanceSettings();
  const lists = await readIndexerLists();
  if (_cache && _cache.settings === s && _cache.lists === lists) return _cache.cfg;
  const maxPerSearch = numberSetting("degoogIndexerMaxPerSearch", s.degoogIndexerMaxPerSearch, { min: 0, max: 500 });
  const maxUrls = numberSetting("degoogIndexerMaxUrls", s.degoogIndexerMaxUrls, { min: 0, max: 100_000_000 });
  const maxHits = numberSetting("degoogIndexerMaxHits", s.degoogIndexerMaxHits, { min: 0, max: 100_000_000 });
  const maxAgeDays = numberSetting("degoogIndexerMaxAgeDays", s.degoogIndexerMaxAgeDays, { min: 0, max: 3650 });
  const queryLimit = numberSetting("degoogIndexerQueryLimit", s.degoogIndexerQueryLimit, { min: 1, max: 500 });
  const searchWorkers = numberSetting("degoogIndexerSearchWorkers", s.degoogIndexerSearchWorkers, { min: 1, max: 64 });
  const rankingWindow = numberSetting("degoogIndexerRankingWindow", s.degoogIndexerRankingWindow, { min: 2, max: 10_000 });
  const limitsOn = maxUrls > 0 || maxHits > 0;
  const pruneSetting = asString(s.degoogIndexerPruneEnabled);
  const pruneEnabled =
    limitsOn && (pruneSetting === "" || pruneSetting === "true" || asBoolean(s.degoogIndexerPruneEnabled));
  const fuzzyRaw = asString(s.degoogIndexerFuzzyEnabled);
  const ratioRaw = parseFloat(asString(s.degoogIndexerFuzzyMinTermRatio) || "0.5");
  const fuzzyMinTermRatio = Math.max(0, Math.min(1, Number.isFinite(ratioRaw) ? ratioRaw : 0.5));
  const cfg: IndexerConfig = {
    maxPerSearch,
    maxUrls,
    maxHits,
    maxAgeDays,
    pruneEnabled,
    fuzzyEnabled: fuzzyRaw !== "false",
    fuzzyMinTermRatio,
    queryLimit,
    searchWorkers,
    isCompressed: asString(s.degoogIndexerCompressed) !== "false",
    rankingWindow,
    domainAllowlist: parseDomains(lists.degoogIndexerDomainAllowlist),
    domainBlocklist: parseDomains(lists.degoogIndexerDomainBlocklist),
    wordBlocklist: parseLines(lists.degoogIndexerWordBlocklist),
  };
  _cache = { settings: s, lists, cfg };
  return cfg;
};

export const isIndexerOn = async (): Promise<boolean> => {
  const settings = await getInstanceSettings();
  return asBoolean(settings.degoogIndexerEnabled);
};
