export const WORD_TABLES_DDL = [
  `CREATE TABLE IF NOT EXISTS word_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    ready INTEGER NOT NULL,
    needs_build INTEGER NOT NULL DEFAULT 0,
    generation INTEGER NOT NULL DEFAULT 1,
    typical_length REAL NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS word_segments (
    id INTEGER PRIMARY KEY,
    pages INTEGER NOT NULL,
    max_page INTEGER NOT NULL,
    common TEXT NOT NULL,
    retired_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS word_fresh (
    word TEXT NOT NULL,
    score INTEGER NOT NULL,
    page INTEGER NOT NULL,
    generation INTEGER NOT NULL,
    PRIMARY KEY (word, score DESC, page, generation)
  ) WITHOUT ROWID`,
];

export const SEGMENT_TABLES_DDL = [
  "CREATE TABLE block (first TEXT NOT NULL UNIQUE, data BLOB NOT NULL)",
  "CREATE TABLE own (word TEXT NOT NULL, docs INTEGER NOT NULL, list BLOB NOT NULL)",
  "CREATE UNIQUE INDEX own_word ON own (word, docs)",
];
