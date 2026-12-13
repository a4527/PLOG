import { getManagementPool } from '../../lib/management-db.js';
import { hasSession, sessionHeaders } from '../../lib/management-session.js';
import { readWorkflowSummary } from '../../lib/workflow-summary.js';

export default async function handler(req, res) {
  sessionHeaders(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return res.status(405).json({error:'Method not allowed'});
  }
  try {
    const db = getManagementPool();
    if (!await hasSession(db,req)) return res.status(401).json({error:'Sign in required'});
    if (process.env.PLOG_WORKFLOW_ENABLED !== 'true') return res.status(200).json({enabled:false});
    return res.status(200).json({enabled:true,...await readWorkflowSummary(db)});
  } catch (error) {
    console.error('Workflow summary failed', error.code ?? error.name);
    return res.status(503).json({error:'Workflow summary unavailable'});
  }
}
