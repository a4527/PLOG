import { automationRoute } from '../../../lib/automation-access.js';
import { closeExpired } from '../../../lib/automation-ingestion.js';

export default automationRoute('POST',async (_req,res,db) =>
  res.status(200).json({ success:true, closed:await closeExpired(db) }));
