import { automationRoute } from '../../../lib/automation-access.js';
import { jobBatchSchema } from '../../../lib/automation-contract.js';
import { ingest } from '../../../lib/automation-ingestion.js';

export default automationRoute('POST', async (req,res,db) => {
  const { success, data } = jobBatchSchema.safeParse(req.body);
  if (!success) return res.status(400).json({ error:'Invalid batch' });
  const result = await ingest(db,data);
  if (!result) return res.status(409).json({ error:'runId is already bound to a different request' });
  return res.status(result.success ? 200 : 422).json(result);
});
