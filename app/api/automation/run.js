import { automationRoute } from '../../lib/automation-access.js';
import { readAutomationRun } from '../../lib/automation-queries.js';
import { runIdSchema } from '../../lib/automation-contract.js';

export default automationRoute('GET',async (req,res,db) => {
  const { success,data } = runIdSchema.safeParse(req.query?.runId);
  if (!success) return res.status(400).json({ error:'Invalid runId' });
  const result = await readAutomationRun(db, data);
  return result ? res.status(200).json(result) : res.status(404).json({ error: 'Run not found' });
});
