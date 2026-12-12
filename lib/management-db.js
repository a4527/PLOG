import { createDbPool } from './db.js';

let pool;

export function getManagementPool() {
  const connectionString = process.env.MANAGEMENT_DATABASE_URL;
  if (!connectionString) throw new Error('MANAGEMENT_DATABASE_URL is required');
  pool ??= createDbPool(connectionString, 2);
  return pool;
}
