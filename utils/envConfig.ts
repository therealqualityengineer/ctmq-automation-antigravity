import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env') });

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

/**
 * Returns the normalized staging origin (e.g. "https://ctmq.onrender.com")
 * from BASE_URL or URL in .env.
 *
 * Strictly rejects localhost/loopback targets so automation only runs against
 * the deployed staging environment.
 */
export function getStagingOrigin(): string {
  const rawUrl = (process.env.BASE_URL || process.env.URL || '').trim();
  if (!rawUrl) {
    throw new Error(
      '[EnvConfig] Missing staging URL. Set URL or BASE_URL in .env to your Render staging environment (e.g. https://<app>.onrender.com/login).'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[EnvConfig] Invalid staging URL in .env: "${rawUrl}". Expected a full https:// URL.`);
  }

  if (LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `[EnvConfig] Localhost target ("${rawUrl}") is not allowed. Localhost is reserved for development; point URL in .env to the Render staging environment.`
    );
  }

  return parsed.origin;
}

export function getStagingHostname(): string {
  return new URL(getStagingOrigin()).hostname;
}

export function getDatabaseUrl(): string {
  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (!dbUrl) {
    throw new Error(
      '[EnvConfig] Missing DATABASE_URL in .env. Add your Neon PostgreSQL connection string for DB verification.'
    );
  }
  return dbUrl;
}
