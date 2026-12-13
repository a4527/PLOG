import { getManagementPool } from '../../lib/management-db.js';
import { hasSession, isJsonRequest, sameOrigin, sessionHeaders } from '../../lib/management-session.js';
import { managementChange, readManagement, writeManagement } from '../../lib/management-records.js';
import { workspaceChange } from '../../lib/workspace-editors.js';

export default async function handler(req, res) {
  sessionHeaders(res);
  if (!['GET', 'POST', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.method !== 'GET' && !sameOrigin(req)) return res.status(403).json({ error: 'Invalid origin' });
  try {
    const db = getManagementPool();
    if (!await hasSession(db, req)) return res.status(401).json({ error: 'Sign in required' });
    if (req.method === 'GET') return res.status(200).json(await readManagement(db));
    if (!isJsonRequest(req)) return res.status(415).json({ error: 'JSON required' });
    const change = ['tag-option', 'job-field'].includes(req.body?.kind)
      ? workspaceChange(req.method, req.body) : managementChange(req.method, req.body);
    if (!change) return res.status(400).json({ error: 'Invalid record' });
    const record = await writeManagement(db, req.method, req.body, change);
    return record
      ? res.status(req.method === 'POST' ? 201 : 200).json(record)
      : res.status(404).json({ error: 'Record not found' });
  } catch (error) {
    if (['23503', '23514', '22007', '22008'].includes(error.code)) {
      return res.status(400).json({ error: 'Invalid record reference or date' });
    }
    console.error('Management data request failed', error.code ?? error.name);
    return res.status(503).json({ error: 'Management records are unavailable' });
  }
}
