import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { getAutomationPool } from '../lib/automation-access.js';
import { jobBatchSchema, jobQueueSchema, jobSchema, runIdSchema } from '../lib/automation-contract.js';
import { ingest } from '../lib/automation-ingestion.js';
import { readAutomationQueue, readAutomationRun } from '../lib/automation-queries.js';
import { mcpSettings, verifyMcpBearer } from '../lib/automation-mcp-auth.js';

import { registerWorkflowTools } from '../lib/workflow-tools.js';

const auth = { securitySchemes: [{ type: 'oauth2', scopes: ['openid', 'offline_access'] }] };
const output = data => ({ structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] });
const error = text => ({ isError: true, content: [{ type: 'text', text }] });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const settings = mcpSettings();
  if (!settings) return res.status(503).json({ error: 'PLOG MCP unavailable' });

  if (req.query?.metadata === '1' && req.method === 'GET') {
    return res.status(200).json({
      resource: settings.resource,
      authorization_servers: [settings.issuer],
      bearer_methods_supported: ['header'],
      scopes_supported: ['openid', 'offline_access'],
    });
  }

  if (!await verifyMcpBearer(req.headers.authorization, settings)) {
    res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${settings.metadata}", scope="openid offline_access"`);
    return res.status(401).json({ error: 'PLOG OAuth authorization required' });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const server = new McpServer({ name: 'PLOG', version: '1.0.0' });
  server.registerTool('list_jobs', {
    description: 'List PLOG postings and original sources for deduplication and reverification. Use nextCursor as after for the next page.',
    inputSchema: jobQueueSchema,
    annotations: { readOnlyHint: true },
    _meta: auth,
  }, async filters => output(await readAutomationQueue(getAutomationPool(), filters)));

  server.registerTool('upsert_job_batch', {
    description: 'Submit up to 50 source-verified recruitment postings to PLOG. Omitted fields are preserved. Retry an identical batch with the same runId.',
    inputSchema: jobBatchSchema.extend({ jobs: z.array(jobSchema).min(1).max(50) }),
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: auth,
  }, async batch => {
    if (!settings.writesEnabled) return error('PLOG write access has not been enabled for this connection.');
    const result = await ingest(getAutomationPool(), batch);
    return result ? output(result) : error('This runId is already bound to a different request.');
  });

  server.registerTool('get_job_batch_result', {
    description: 'Look up a PLOG batch by runId to confirm saving or decide whether a retry is needed.',
    inputSchema: z.object({ runId: runIdSchema }).strict(),
    annotations: { readOnlyHint: true },
    _meta: auth,
  }, async ({ runId }) => {
    const result = await readAutomationRun(getAutomationPool(), runId);
    return result ? output(result) : error('Run not found.');
  });

  if (process.env.PLOG_WORKFLOW_ENABLED === 'true') {
    registerWorkflowTools(server,settings,auth,getAutomationPool,output,error);
  }

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.once('close', () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
