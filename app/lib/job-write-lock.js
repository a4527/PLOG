// Use the same transaction lock for source ingestion and manual deadline changes.
export const jobWriteLock = 'SELECT pg_advisory_xact_lock(7045392681)';
