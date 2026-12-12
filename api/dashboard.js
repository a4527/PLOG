import { getPool } from '../lib/db.js';
import { readDashboard } from '../lib/dashboard-query.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { scope = 'all' } = req.query ?? {};
  if (scope !== 'all' && scope !== 'active') {
    return res.status(400).json({ error: 'Invalid analysis scope' });
  }
  try {
    return res.status(200).json(await readDashboard(getPool(), scope === 'active'));
  } catch (error) {
    console.error('Dashboard database query failed', error.code ?? error.name);
    return res.status(503).json({ error: 'Dashboard data unavailable' });
  }
}
