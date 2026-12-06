import { Pool, QueryResultRow } from 'pg';
import { getDatabaseUrl } from './envConfig';

let pool: Pool | null = null;

function normalizeNeonConnectionString(raw: string): string {
  // pg v8 warns on sslmode=require; Neon uses verified TLS certs, so verify-full avoids the warning safely
  return raw.replace(/([?&])sslmode=require(&|$)/i, '$1sslmode=verify-full$2');
}

function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: normalizeNeonConnectionString(getDatabaseUrl()),
      max: 3,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 30_000,
    });
  }
  return pool;
}

/**
 * Runs a parameterized SQL query against the Neon staging PostgreSQL database.
 */
export async function queryDb<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const result = await getPool().query<T>(sql, params);
  return result.rows;
}

/**
 * Returns the first matching row from a parameterized SQL query, or null if none.
 */
export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await queryDb<T>(sql, params);
  return rows[0] ?? null;
}

/**
 * Verifies Neon PostgreSQL connectivity and wakes up an idle Neon compute branch.
 */
export async function verifyDbConnection(): Promise<{ database: string; now: string }> {
  const row = await queryOne<{ database: string; now: string }>(
    'SELECT current_database() AS database, NOW()::text AS now'
  );
  if (!row) {
    throw new Error('[DbClient] Failed to query Neon PostgreSQL database.');
  }
  return row;
}

/**
 * Closes the shared PostgreSQL connection pool cleanly.
 */
export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
