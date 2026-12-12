import pg from 'pg';

let pool;

export function createDbPool(connectionString, max) {
  const db = new pg.Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  });
  db.on('error', error => console.error('Idle database connection failed', error.code ?? error.name));
  return db;
}

export function getPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');
  pool ??= createDbPool(connectionString, 3);
  return pool;
}
