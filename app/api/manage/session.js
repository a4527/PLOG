import { getManagementPool } from '../../lib/management-db.js';
import { acceptLoginAttempt, endSession, hasSession, isJsonRequest, passwordMatches,
  sameOrigin, sessionHeaders, startSession } from '../../lib/management-session.js';

export default async function handler(req, res) {
  sessionHeaders(res);
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.method !== 'GET' && !sameOrigin(req)) return res.status(403).json({ error: 'Invalid origin' });

  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return res.status(503).json({ error: 'Management authentication is unavailable' });
  try {
    const db = getManagementPool();
    if (req.method === 'GET') return res.status(200).json({ authenticated: await hasSession(db, req) });
    if (req.method === 'DELETE') {
      await endSession(db, req, res);
      return res.status(200).json({ authenticated: false });
    }
    if (!isJsonRequest(req)) return res.status(415).json({ error: 'JSON required' });
    if (!await acceptLoginAttempt(db, req)) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({ error: 'Too many attempts' });
    }
    if (!passwordMatches(req.body?.password, password)) return res.status(401).json({ error: 'Invalid password' });
    await startSession(db, res);
    return res.status(200).json({ authenticated: true });
  } catch (error) {
    console.error('Management session failed', error.code ?? error.name);
    return res.status(503).json({ error: 'Management authentication is unavailable' });
  }
}
