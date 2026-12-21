import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceKey, verifiedSourceKeys, redundantCandidates, isStatusOnly} from '../lib/workflow-policy.js';

test('only known platform IDs collapse URL variants and different postings stay distinct', () => {
  assert.equal(sourceKey('https://m.jobkorea.co.kr/Recruit/GI_Read/50510132?PageGbn=MST&sc=226'),
    sourceKey('https://www.jobkorea.co.kr/Recruit/GI_Read/50510132'));
  assert.notEqual(sourceKey('https://www.jobkorea.co.kr/Recruit/GI_Read/50377929'),
    sourceKey('https://www.jobkorea.co.kr/Recruit/GI_Read/50510132'));
  assert.equal(sourceKey('https://m.saramin.co.kr/job-search/view?rec_idx=55784919'),
    sourceKey('https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=55784919'));
  assert.notEqual(sourceKey('https://www.amazon.jobs/en/jobs/10596225/associate-solutions-architect'),
    sourceKey('https://www.amazon.jobs/en/jobs/10596227/associate-solutions-architect'));
  assert.notEqual(sourceKey('https://not-jobkorea.co.kr/Recruit/GI_Read/50510132'),
    sourceKey('https://www.jobkorea.co.kr/Recruit/GI_Read/50510132'));
  assert.notEqual(sourceKey('https://example.invalid/jobs?id=1'),sourceKey('https://example.invalid/jobs?id=2'));
  assert.equal(sourceKey('https://example.invalid/jobs?id=1&utm_source=x#top'),sourceKey('https://example.invalid/jobs?id=1'));
});

test('known closed reusable links are not permanently suppressed', () => {
  const keys=verifiedSourceKeys([
    {url:'https://example.invalid/cloud',effective_status:'closed'},
    {url:'https://www.jobkorea.co.kr/Recruit/GI_Read/123',effective_status:'closed'},
    {url:'https://example.invalid/open',effective_status:'open'},
  ]);
  assert.deepEqual([...keys],['jobkorea:123','https://example.invalid/open']);
});

test('reconciliation preserves active leases and prefers prepared or executable candidates', () => {
  const row=(id,status,target_url,prepared=false)=>({id,status,target_url,prepared});
  const url='https://www.jobkorea.co.kr/Recruit/GI_Read/';
  const rows=[row('1','blocked',url+'1'),row('2','pending',url+'1'),
    row('3','running',url+'2'),row('4','pending',url+'2'),
    row('5','blocked',url+'3'),row('6','retry_wait',url+'4',true),row('7','pending',url+'4')];
  assert.deepEqual(redundantCandidates(rows,new Set(['jobkorea:3','jobkorea:2'])),[
    {id:'4',reason:'already_verified_source'},
    {id:'7',reason:'duplicate_candidate',keptTaskId:'6'},
    {id:'1',reason:'duplicate_candidate',keptTaskId:'2'},
    {id:'5',reason:'already_verified_source'},
  ]);
});

test('existing status checks cannot overwrite technical taxonomy or identity', () => {
  assert.equal(isStatusOnly({jobId:'1',recruitmentStatus:'closed',verificationStatus:'verified',sources:[]}),true);
  assert.equal(isStatusOnly({deadline:'2027-01-09',verificationStatus:'verified'}),true);
  assert.equal(isStatusOnly({recruitmentStatus:'unknown'}),false);
  assert.equal(isStatusOnly({recruitmentStatus:'open',technologies:['AWS']}),false);
  assert.equal(isStatusOnly({recruitmentStatus:'open',title:'Different title'}),false);
});
