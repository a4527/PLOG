import { z } from 'zod';
import { jobSchema } from './automation-contract.js';
import { checkpointWorkflow, claimWorkflowTask, persistWorkflowTask } from './automation-workflow.js';
import { readWorkflowSummary } from './workflow-summary.js';

const lease = {
  taskId:z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n),
  leaseToken:z.uuid(),
};
const evidence = z.string().trim().min(1).max(500);
const source = z.url({protocol:/^https?$/}).max(2048).refine(value => {
  const url = URL.parse(value);
  return Boolean(url?.hostname && !url.username && !url.password);
});
const action = z.discriminatedUnion('action', [
  z.object({action:z.literal('search'),urls:z.array(source).min(1).max(20)}).strict(),
  z.object({action:z.literal('finish_search'),urls:z.array(source).max(20),evidence}).strict(),
  z.object({action:z.literal('retry'),reason:z.enum(['source_unavailable','rate_limited','timeout','temporary_failure'])}).strict(),
  z.object({action:z.literal('skip'),reason:z.enum(['duplicate','out_of_scope','explicitly_closed','withdrawn']),evidence}).strict(),
  z.object({action:z.literal('prepare'),job:jobSchema}).strict(),
]);

export function registerWorkflowTools(server, settings, auth, getDb, output, error) {
  const add = (name, description, inputSchema, handler, readOnly = false) => {
    server.registerTool(name, {
      description,inputSchema,_meta:auth,annotations:{readOnlyHint:readOnly,destructiveHint:false},
    }, async input => {
      if (!readOnly && !settings.writesEnabled) return error('PLOG write access is disabled.');
      try {
        const result = await handler(getDb(), input);
        return result ? output(result) : error('Invalid or expired task lease, transition, or verification evidence.');
      } catch (problem) {
        console.error('Workflow operation failed',problem.code ?? problem.name);
        return error('Workflow operation failed. Check the existing runId before retrying a write.');
      }
    });
  };
  add('get_daily_run_status','Read the KST daily workflow summary and backlog. Does not create tasks.',
    z.object({}).strict(),readWorkflowSummary,true);
  add('claim_job_task','Claim one available new-posting search, candidate verification, or weekly deadline-unknown status-only check. Reconciles redundant queue entries. A null task means stop this execution.',
    z.object({}).strict(),claimWorkflowTask);
  add('checkpoint_job_task','Record deduplicated search candidates, finish search with evidence, defer failure, skip with evidence, or freeze one verified job. Existing status checks accept only deadline, recruitment status and source evidence.',
    z.object({...lease,checkpoint:action}).strict(),
    (db,{taskId,leaseToken,checkpoint}) => checkpointWorkflow(db,{taskId,leaseToken,...checkpoint}));
  add('persist_job_task','Persist the frozen job and its confirmed runId result atomically. Use get_job_batch_result if the reply is lost.',
    z.object(lease).strict(),persistWorkflowTask);
}

