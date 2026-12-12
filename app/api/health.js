import { getPool } from '../lib/db.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false });
  }

  try {
    await getPool().query('SELECT 1 FROM v_job_summary');
    return res.status(200).json({ success: true });
  } catch {
    return res.status(503).json({ success: false });
  }
}
