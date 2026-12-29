import type { IndexRow } from "../recorders/default";
import type { IndexerHitRow } from "../../../shared/indexer";
import type { IndexerConfig } from "./config";
import type { WordJobTarget } from "../words/job-worker";

export interface ExportRow {
  query_norm: string;
  engine_type: string;
  url: string;
  url_norm: string;
  source_engine: string;
  title: string;
  snippet: string;
  thumbnail: string | null;
  image_url: string | null;
  is_gif: number | null;
  duration: string | null;
  extras_json: string | null;
  first_seen: number;
  last_seen: number;
  source_instance: string | null;
  best_position?: number | null;
  pos_sum?: number | null;
  hit_count?: number | null;
  sources_json?: string | null;
  filters_json?: string | null;
  meta_json?: string | null;
}

export interface UrlRow {
  url: string;
  source_engine: string;
  title: string;
  snippet: string;
  thumbnail: string | null;
  image_url: string | null;
  is_gif: number | null;
  duration: string | null;
  extras_json: string | null;
}

export interface TypeCounts {
  hits: number;
  urls: number;
  queries: number;
  packed: number;
}

export interface IndexerAdapter {
  boot(): Promise<void>;
  open(type: string): Promise<void>;
  discoverTypes(): string[];
  close(): Promise<void>;
  checkpoint(type: string): Promise<void>;
  holdExport(type: string): string;
  touchHold(id: string): void;
  freeExport(id: string): void;

  writeBatch(type: string, rows: IndexRow[], now: number, window: number, isPacking?: boolean): Promise<void>;
  importRows(type: string, rows: ExportRow[], isPacking?: boolean): Promise<{ urls: number; hits: number }>;

  queryExact(type: string, queryNorm: string, limit: number, offset?: number): Promise<UrlRow[]>;
  queryFuzzy(type: string, queryNorm: string, limit: number, offset?: number): Promise<UrlRow[]>;
  queryWords(type: string, queryNorm: string, depth: number, minHeld: number): Promise<UrlRow[] | null>;
  wordJob(type: string): Promise<WordJobTarget | null>;
  isPlainFile(type: string): boolean;
  agreeOnCompression(isWanted: boolean): Promise<boolean>;
  leaveCompression(): Promise<void>;
  pageJob(type: string, isPacking: boolean): Promise<WordJobTarget | null>;
  querySubstring(
    type: string,
    queryNorm: string,
    needles: string[],
    limit: number,
    offset?: number,
  ): Promise<UrlRow[]>;

  getTypeCounts(type: string): Promise<TypeCounts>;
  totalDbSize(types: string[]): Promise<number>;

  listHitsForType(type: string, q: string | undefined, limit: number, offset: number): Promise<IndexerHitRow[]>;
  countHitsForType(type: string, q: string | undefined): Promise<number>;
  sampleRows(type: string, limit: number): Promise<ExportRow[]>;
  exportBatches(type: string, size: number): AsyncIterable<ExportRow[]>;

  deleteHitsForType(type: string, ids: number[]): Promise<void>;
  clearType(type: string): Promise<void>;
  pruneType(type: string, cfg: IndexerConfig): Promise<void>;
}
