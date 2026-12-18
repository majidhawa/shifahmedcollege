
import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var pgPool: Pool | undefined;
}

function getDatabaseConfig() {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (!databaseUrl) {
    throw new Error(
      '[Database Configuration] DATABASE_URL is missing. Check your .env.local file.'
    );
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error(
      '[Database Configuration] DATABASE_URL is not a valid PostgreSQL connection URL.'
    );
  }

  if (
    parsedUrl.protocol !== 'postgres:' &&
    parsedUrl.protocol !== 'postgresql:'
  ) {
    throw new Error(
      '[Database Configuration] DATABASE_URL must use postgres:// or postgresql://.'
    );
  }

  const password = decodeURIComponent(parsedUrl.password);

  if (!password) {
    throw new Error(
      '[Database Configuration] DATABASE_URL does not contain a valid database password.'
    );
  }

  return databaseUrl;
}

function createPool() {
  const connectionString = getDatabaseConfig();

  return new Pool({
    connectionString,

    ssl:
      process.env.NODE_ENV === 'production'
        ? { rejectUnauthorized: false }
        : false,

    max: 5,
    min: 0,

    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,

    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,

    statement_timeout: 60000,
    idle_in_transaction_session_timeout: 30000,
  });
}

const pool =
  global.pgPool ??
  createPool();

// Reuse the same pool during development hot reloads.
if (process.env.NODE_ENV !== 'production') {
  global.pgPool = pool;
}

// Log unexpected idle-client errors.
pool.on('error', (error) => {
  console.error('[PostgreSQL Pool] Unexpected idle client error:', {
    message: error.message,
    code: (error as NodeJS.ErrnoException).code,
    timestamp: new Date().toISOString(),
  });
});

export default pool;

export { pool };

export const sql = pool;
