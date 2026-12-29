import type { PgSql } from "./statements";

const SCHEMA = "degoog_compression";
const MARK_AGAIN_MS = 30_000;
const GONE_AFTER = "15 minutes";
const LOCK_NAME = "degoog-compression-marks";

export class CompressionMarks {
  private readonly _id = crypto.randomUUID();
  private _markedAt = 0;

  constructor(private readonly _sql: PgSql) {}

  private async _exists(): Promise<boolean> {
    const [{ found }] = await this._sql<{ found: boolean }[]>`
      SELECT to_regclass(${`${SCHEMA}.marks`}) IS NOT NULL AS found
    `;
    return found;
  }

  private async _create(): Promise<void> {
    if (await this._exists()) return;
    await this._sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_NAME}, 0))`;
      await tx`CREATE SCHEMA IF NOT EXISTS ${tx(SCHEMA)}`;
      await tx`
        CREATE TABLE IF NOT EXISTS ${tx(SCHEMA)}.marks (instance UUID PRIMARY KEY, seen_at TIMESTAMPTZ NOT NULL)
      `;
    });
  }

  private async _mark(): Promise<void> {
    if (Date.now() - this._markedAt < MARK_AGAIN_MS) return;
    const sql = this._sql;
    await this._create();
    await sql`DELETE FROM ${sql(SCHEMA)}.marks WHERE seen_at < now() - ${GONE_AFTER}::interval`;
    await sql`
      INSERT INTO ${sql(SCHEMA)}.marks (instance, seen_at) VALUES (${this._id}, now())
      ON CONFLICT (instance) DO UPDATE SET seen_at = excluded.seen_at
    `;
    this._markedAt = Date.now();
  }

  async unmark(): Promise<void> {
    if (this._markedAt === 0) return;
    await this._sql`DELETE FROM ${this._sql(SCHEMA)}.marks WHERE instance = ${this._id}`;
    this._markedAt = 0;
  }

  async agree(isWanted: boolean): Promise<boolean> {
    if (isWanted) {
      await this._mark();
      return true;
    }
    await this.unmark();
    if (!(await this._exists())) return false;
    const sql = this._sql;
    const [{ others }] = await sql<{ others: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM ${sql(SCHEMA)}.marks WHERE seen_at > now() - ${GONE_AFTER}::interval
      ) AS others
    `;
    return others;
  }
}
