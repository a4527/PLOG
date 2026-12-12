import { readFile } from 'node:fs/promises';
import { jobBatchSchema } from '../lib/automation-contract.js';

const [path] = process.argv.slice(2);
const target = process.env.PLOG_AUTOMATION_ORIGIN;
const key = process.env.AUTOMATION_API_KEY;
if (!path || !target || !key) {
  throw new Error('Set PLOG_AUTOMATION_ORIGIN and AUTOMATION_API_KEY, then pass a JSON file.');
}
const origin = new URL(target);
if (origin.protocol !== 'https:' || origin.username || origin.password ||
    origin.pathname !== '/' || origin.search || origin.hash) {
  throw new Error('PLOG_AUTOMATION_ORIGIN must be an HTTPS origin.');
}
const batch = jobBatchSchema.parse(JSON.parse(await readFile(path,'utf8')));
const headers = { Authorization:'Bearer '+key, 'Content-Type':'application/json' };
if (process.env.PLOG_VERCEL_TRUSTED_TOKEN) {
  headers['x-vercel-trusted-oidc-idp-token'] = process.env.PLOG_VERCEL_TRUSTED_TOKEN;
}

const response = await fetch(new URL('/api/automation/jobs/upsert',origin),{
  method:'POST',headers,body:JSON.stringify(batch),redirect:'error',signal:AbortSignal.timeout(90000),
});
if (!response.headers.get('content-type')?.includes('application/json')) {
  console.error('PLOG did not return JSON (HTTP '+response.status+').');
  process.exitCode = 1;
} else {
  const result = await response.json();
  console.log(JSON.stringify(result,null,2));
  if (!response.ok || result.status === 'partial') process.exitCode = 1;
}
