import { EXPORT_SCHEMA_DDL } from "../../export/schema";
import { PAGE_TABLES_DDL } from "./page-store";

export const URLS_UPDATE_TRIGGER = `CREATE TRIGGER IF NOT EXISTS urls_au AFTER UPDATE ON urls
  WHEN old.title IS NOT new.title OR old.snippet IS NOT new.snippet OR old.url IS NOT new.url
  BEGIN
    INSERT INTO urls_fts(urls_fts, rowid, title, snippet, url)
    VALUES('delete', old.id, old.title, old.snippet, old.url);
    INSERT INTO urls_fts(rowid, title, snippet, url)
    VALUES (new.id, new.title, new.snippet, new.url);
  END`;

export const FTS_TRIGGERS_DDL = [
  `CREATE TRIGGER IF NOT EXISTS urls_ai AFTER INSERT ON urls BEGIN
    INSERT INTO urls_fts(rowid, title, snippet, url)
    VALUES (new.id, new.title, new.snippet, new.url);
  END`,
  `CREATE TRIGGER IF NOT EXISTS urls_ad AFTER DELETE ON urls BEGIN
    INSERT INTO urls_fts(urls_fts, rowid, title, snippet, url)
    VALUES('delete', old.id, old.title, old.snippet, old.url);
  END`,
  URLS_UPDATE_TRIGGER,
];

const FTS_TABLE_DDL = `CREATE VIRTUAL TABLE IF NOT EXISTS urls_fts USING fts5(
  title, snippet, url,
  content='urls', content_rowid='id'
)`;

export const SQLITE_SCHEMA_DDL = [...EXPORT_SCHEMA_DDL, FTS_TABLE_DDL, ...PAGE_TABLES_DDL];
