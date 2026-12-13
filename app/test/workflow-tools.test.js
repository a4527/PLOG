import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerWorkflowTools } from '../lib/workflow-tools.js';

function tools(writesEnabled) {
  const registered = new Map();
  const server = {registerTool(name, settings, run) { registered.set(name,{settings,run}); }};
  registerWorkflowTools(server,{writesEnabled},{},() => {
    throw new Error('Write guard should run before touching the database');
  }, value => value, message => ({error:message}));
  return registered;
}

test('workflow MCP mutations obey the existing write switch', async () => {
  const registered = tools(false);
  assert.equal(registered.get('get_daily_run_status').settings.annotations.readOnlyHint,true);
  for (const name of ['claim_job_task','checkpoint_job_task','persist_job_task']) {
    assert.match((await registered.get(name).run({})).error,/write access is disabled/);
  }
});

test('workflow rejects non-http candidates and requires evidence to finish or skip', () => {
  const { settings:{inputSchema} } = tools(true).get('checkpoint_job_task');
  const lease = {taskId:'42',leaseToken:randomUUID()};
  const valid = (checkpoint) => inputSchema.safeParse({...lease,checkpoint}).success;
  assert.equal(valid({action:'search',urls:['https://example.invalid/1']}),true);
  assert.equal(valid({action:'search',urls:['https://someone:secret@example.invalid/1']}),false);
  assert.equal(valid({action:'finish_search',urls:[],evidence:'Checked official listing'}),true);
  assert.equal(valid({action:'finish_search',urls:[]}),false);
  assert.equal(valid({action:'skip',reason:'duplicate',evidence:''}),false);
});
