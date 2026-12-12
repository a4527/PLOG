import test from 'node:test';
import assert from 'node:assert/strict';
import { jobBatchSchema, jobSchema, jobQueueSchema } from '../lib/automation-contract.js';

test('an invalid URL rejects its item while preserving a valid batch envelope', () => {
  const jobs = [
    { title:'Cloud Engineer', companyName:'Fixture', sources:[{ platform:'Fixture', url:'https://example.invalid/job' }] },
    { sources:[{ platform:'Fixture', url:'invalid URL' }] },
  ];
  assert.equal(jobBatchSchema.safeParse({ schemaVersion:'1.0', runId:'fixture', jobs }).success,true);
  assert.equal(jobSchema.safeParse(jobs[0]).success,true);
  assert.equal(jobSchema.safeParse(jobs[1]).success,false);
});

test('partial updates accept explicit false and absence without personal fields', () => {
  assert.equal(jobSchema.safeParse({ jobId:'42', entryEligible:false, technologies:[] }).success,true);
  assert.equal(jobSchema.safeParse({ jobId:'42', notes:'private application data' }).success,false);
});

test('automation queue validates cursor and date filters', () => {
  const query = jobQueueSchema.parse({ after:'42', limit:'10', verifiedBefore:'2027-01-01T09:00:00+09:00' });
  assert.equal(query.limit,10);
  assert.equal(jobQueueSchema.safeParse({ after:'9223372036854775808' }).success,false);
});
