import { automationRoute } from '../../lib/automation-access.js';
import { runIdSchema } from '../../lib/automation-contract.js';

export default automationRoute('GET',async (req,res,db) => {
  const { success,data } = runIdSchema.safeParse(req.query?.runId);
  if (!success) return res.status(400).json({ error:'Invalid runId' });
  const { rows:[run] } = await db.query('SELECT result FROM ingestion_runs WHERE run_id=$1',[data]);
  return run ? res.status(200).json(run.result) : res.status(404).json({ error:'Run not found' });
});
