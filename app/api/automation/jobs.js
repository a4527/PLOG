import { automationRoute } from '../../lib/automation-access.js';
import { readAutomationQueue } from '../../lib/automation-queries.js';
import { jobQueueSchema } from '../../lib/automation-contract.js';

export default automationRoute('GET',async (req,res,db) => {
  const { success,data } = jobQueueSchema.safeParse(req.query ?? {});
  if (!success) return res.status(400).json({ error:'Invalid filters' });
  return res.status(200).json(await readAutomationQueue(db, data));
});
