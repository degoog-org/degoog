import type { PageText } from "./page-words";
import type { Piece } from "./pieces";

export const RETIRED_GRACE_MS = 60_000;

export interface SegmentInfo {
  id: number;
  pages: number;
  common: ReadonlyMap<string, number>;
}

export interface WordView {
  segments: SegmentInfo[];
  typicalLength: number;
}

export interface FoundList {
  word: string;
  docs: number;
  list: Uint8Array | null;
}

export interface LongerWord {
  prefix: string;
  word: string;
  docs: number;
}

export interface WordLookup {
  lists: FoundList[];
  longer: LongerWord[];
}

export interface FreshList {
  word: string;
  pages: number[];
  scores: number[];
}

export interface PickSpot {
  segments: number[];
  lane: number;
  lanes: number;
}

export interface WordStore {
  view(): Promise<WordView | null>;
  lookup(view: WordView, words: string[], prefixes: string[]): Promise<WordLookup>;
  lists(view: WordView, words: string[]): Promise<FoundList[]>;
  fresh(words: string[], limit: number): Promise<FreshList[]>;
  pages(ids: number[]): Promise<PageText[]>;
  holders(piece: Piece, spot: PickSpot, visit: (page: number) => void): Promise<boolean>;
}

export interface MergeSource {
  word: Uint8Array;
  docs: number;
  advance(): boolean | Promise<boolean>;
  entries(visit: (page: number, score: number) => void): void;
  close(): void;
}

export interface SegmentSink {
  own(word: string, docs: number, list: Uint8Array): Promise<void> | void;
  block(first: string, data: Uint8Array): Promise<void> | void;
  close(): Promise<void>;
}

export interface MergedSegment {
  id: number;
  pages: number;
  common: [string, number][];
}

export interface FinishedSegment extends MergedSegment {
  maxPage: number;
  typicalLength?: number;
}

export interface Publication {
  segment: FinishedSegment | null;
  retired: number[];
  generation: number;
  buildAnswered?: number;
}

export interface WordState {
  ready: boolean;
  buildAsked: number;
  typicalLength: number;
  freshPages: number;
  maxPage: number;
  segments: { id: number; pages: number }[];
}

export interface WordWarehouse {
  readonly blockBytes: number;
  acquire(): Promise<boolean>;
  release(): Promise<void>;
  state(): Promise<WordState>;
  sweep(): Promise<void>;
  nextGeneration(): Promise<number>;
  pagesAfter(id: number, limit: number): Promise<PageText[]>;
  sink(id: number): Promise<SegmentSink>;
  freshSource(generation: number): Promise<MergeSource>;
  segmentSources(id: number): Promise<MergeSource[]>;
  publish(publication: Publication): Promise<void>;
  discard(id: number): Promise<void>;
  close(): Promise<void>;
}
