import { Pool, QueryResultRow } from 'pg';
import { getDatabaseUrl } from './envConfig';

/**
 * PERMANENT FRAMEWORK POLICY — STRICTLY READ-ONLY DATABASE ACCESS
 *
 * The automation framework and all QA agents have STRICTLY READ-ONLY access to
 * the database. Data creation, modification, and deletion/cleanup MUST happen
 * exclusively through the application UI or official backend API endpoints.
 *
 * Enforcement is dual-layered:
 * 1. Application-level SQL validator (`assertReadOnlySql`) rejects any mutating,
 *    DDL, DCL, transaction-control, locking, or multi-statement SQL before it
 *    ever reaches PostgreSQL.
 * 2. Database-level session/transaction guard wraps every query in
 *    `BEGIN TRANSACTION READ ONLY`, ensuring PostgreSQL itself rejects any
 *    write attempt (including via volatile functions).
 */

const ALLOWED_LEADING_SQL = /^(?:SELECT|WITH|SHOW|EXPLAIN)\b/i;

const FORBIDDEN_SQL_KEYWORDS =
  /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT|DROP|ALTER|TRUNCATE|CREATE|REPLACE|GRANT|REVOKE|VACUUM|REINDEX|CLUSTER|LOCK|CALL|DO|COPY|SET|RESET|COMMIT|ROLLBACK|BEGIN|START|SAVEPOINT|RELEASE|PREPARE|EXECUTE|DEALLOCATE|COMMENT|SECURITY|DISCARD|LISTEN|NOTIFY|UNLISTEN|LOAD|CHECKPOINT|IMPORT|REFRESH|REASSIGN|MOVE|FETCH|CLOSE|DECLARE)\b/i;

const FORBIDDEN_SELECT_INTO = /\bSELECT\b[\s\S]*\bINTO\b/i;
const FORBIDDEN_ROW_LOCK = /\bFOR\s+(?:NO\s+KEY\s+)?(?:UPDATE|SHARE|KEY\s+SHARE)\b/i;

const READ_ONLY_VIOLATION_PREFIX =
  '[DbClient] BLOCKED (STRICTLY READ-ONLY DB POLICY):';

let pool: Pool | null = null;

function sanitizeSqlForInspection(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, " '' ")
    .replace(/'(?:''|[^'])*'/g, " '' ")
    .trim();
}

/**
 * Validates that a SQL statement is strictly read-only.
 * Throws immediately on any write, DDL, DCL, locking, or multi-statement SQL.
 */
export function assertReadOnlySql(sql: string): void {
  if (typeof sql !== 'string' || !sql.trim()) {
    throw new Error(`${READ_ONLY_VIOLATION_PREFIX} SQL query must be a non-empty string.`);
  }

  const sanitized = sanitizeSqlForInspection(sql);
  if (!sanitized) {
    throw new Error(`${READ_ONLY_VIOLATION_PREFIX} Empty SQL query after stripping comments.`);
  }

  if (sanitized.includes('/*') || sanitized.includes('*/')) {
    throw new Error(`${READ_ONLY_VIOLATION_PREFIX} Malformed or unclosed SQL comment is not permitted.`);
  }

  const singleStatement = sanitized.replace(/;\s*$/, '');
  if (singleStatement.includes(';')) {
    throw new Error(
      `${READ_ONLY_VIOLATION_PREFIX} Multi-statement SQL is permanently forbidden. Execute a single read-only SELECT query.`
    );
  }

  if (!ALLOWED_LEADING_SQL.test(singleStatement)) {
    throw new Error(
      `${READ_ONLY_VIOLATION_PREFIX} Only read-only SELECT/WITH/SHOW/EXPLAIN queries are allowed. Use the application UI or official API endpoints for create/modify/delete operations.`
    );
  }

  const forbiddenMatch = singleStatement.match(FORBIDDEN_SQL_KEYWORDS);
  if (forbiddenMatch) {
    throw new Error(
      `${READ_ONLY_VIOLATION_PREFIX} Forbidden keyword "${forbiddenMatch[1].toUpperCase()}" detected. Database access is strictly read-only; mutations and table modifications must NEVER occur via DB.`
    );
  }

  if (FORBIDDEN_SELECT_INTO.test(singleStatement)) {
    throw new Error(
      `${READ_ONLY_VIOLATION_PREFIX} "SELECT ... INTO" is forbidden. Database access is strictly read-only.`
    );
  }

  if (FORBIDDEN_ROW_LOCK.test(singleStatement)) {
    throw new Error(
      `${READ_ONLY_VIOLATION_PREFIX} Row-locking clauses (FOR UPDATE / FOR SHARE) are forbidden. Database access is strictly read-only.`
    );
  }
}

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
 * Runs a strictly read-only parameterized SQL query against the Neon staging PostgreSQL database.
 * Enforces both SQL-level validation and a PostgreSQL `READ ONLY` transaction.
 */
export async function queryDb<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  assertReadOnlySql(sql);

  const client = await getPool().connect();
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');
    const result = await client.query<T>(sql, params);
    await client.query('COMMIT');
    return result.rows;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Returns the first matching row from a strictly read-only parameterized SQL query, or null if none.
 */
export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await queryDb<T>(sql, params);
  return rows[0] ?? null;
}

/**
 * Verifies Neon PostgreSQL connectivity (read-only) and wakes up an idle Neon compute branch.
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
