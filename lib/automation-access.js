import { createHash, timingSafeEqual } from 'node:crypto';
import { createDbPool } from './db.js';

let pool;
const digest = text => createHash('sha256').update(text).digest();

export function getAutomationPool() {
  const url = process.env.AUTOMATION_DATABASE_URL;
  if (!url) throw new Error('AUTOMATION_DATABASE_URL is required');
  pool ??= createDbPool(url, 2);
  return pool;
}

export function automationRoute(method, callback) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== method) {
      res.setHeader('Allow', method);
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const key = process.env.AUTOMATION_API_KEY;
    const connectionString = process.env.AUTOMATION_DATABASE_URL;
    if (!key || !connectionString) return res.status(503).json({ error: 'Automation is unavailable' });

    const provided = req.headers.authorization;
    if (typeof provided !== 'string' || provided.length > 512 ||
        !timingSafeEqual(digest(provided), digest('Bearer ' + key))) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    try {
      return await callback(req, res, getAutomationPool());
    } catch (error) {
      console.error('Automation request failed', error.code ?? error.name);
      return res.status(503).json({ error: 'Automation is unavailable' });
    }
  };
}
