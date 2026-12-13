import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceChange } from '../lib/workspace-editors.js';

test('tag choices validate known fields, palette and retired statuses', () => {
  const change = {kind:'tag-option',changes:{field:'status',label:' 전화 면접 ',color:'pink'}};
  assert.deepEqual(workspaceChange('PATCH',change).values,['status','전화 면접','pink']);
  for (const changes of [{color:'red;'}, {field:'deadline'}, {label:'미지원'}]) {
    assert.equal(workspaceChange('PATCH',{...change,changes:{...change.changes,...changes}}),null);
  }
});

test('manual deadline distinguishes date, timestamp, empty and source value', () => {
  const change = {kind:'job-field',id:'1',changes:{field:'deadline'}};
  const set = (value) => workspaceChange('PATCH',{...change,changes:{...change.changes,value}});
  assert.deepEqual(set({date:'2026-12-15',at:null}).values,['1','deadline','{"date":"2026-12-15","at":null}']);
  assert.ok(set({date:null,at:'2026-12-15T23:00:00+09:00'}));
  assert.equal(set({date:'2026-12-32',at:null}),null);
  assert.equal(set({date:null,at:null}),null);
  assert.equal(set(null).values[2],'null');
  const reset = workspaceChange('PATCH',{...change,changes:{...change.changes,automatic:true}});
  assert.match(reset.statement,/fields - \$2::text/);
  assert.equal(workspaceChange('PATCH',{...change,changes:{...change.changes,automatic:true,value:null}}),null);
});

test('public tag overrides update separate fields without writing the source record', () => {
  const change = workspaceChange('PATCH',{kind:'job-field',id:'42',changes:{field:'platform',value:'기업 공식'}});
  assert.match(change.statement,/INSERT INTO job_manual_values/);
  assert.deepEqual(change.values,['42','platform','"기업 공식"']);
  assert.equal(workspaceChange('PATCH',{kind:'job-field',id:'-1',changes:{field:'platform',value:'기업 공식'}}),null);
});
