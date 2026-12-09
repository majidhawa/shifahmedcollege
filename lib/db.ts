
import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var pgPool: Pool | undefined;
}

const pool =
  global.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,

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

// Default export for routes using:
// import pool from '@/lib/db';
export default pool;

// Named export for files using:
// import { pool } from '@/lib/db';
export { pool };

// Named export for files using:
// import { sql } from '@/lib/db';
export const sql = pool;
