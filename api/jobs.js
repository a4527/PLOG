import { getPool } from '../lib/db.js';
import { jobListParams, readJobList } from '../lib/job-list.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const filters = jobListParams(req.query ?? {});
  if (!filters) return res.status(400).json({ error: 'Invalid job filters' });

  try {
    return res.status(200).json(await readJobList(getPool(), filters));
  } catch (error) {
    console.error('Job list database query failed', error.code ?? error.name);
    return res.status(503).json({ error: 'Job list unavailable' });
  }
}
