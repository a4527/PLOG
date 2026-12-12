import test from 'node:test';
import assert from 'node:assert/strict';
import { managementChange, writeManagement } from '../lib/management-records.js';

test('updating support status preserves unmentioned notes and import metadata', () => {
  const change = managementChange('PATCH',{kind:'application',id:'5',changes:{status:'면접'}});
  assert.match(change.statement,/SET status = \$1\s+WHERE id = \$2/);
  assert.deepEqual(change.values,['면접','5']);
  assert.equal(managementChange('PATCH',{kind:'application',id:'5',changes:{notion_page_id:'legacy'}}),null);
});

test('entering a scheduled time clears the alternative date without changing other fields', () => {
  const change = managementChange('PATCH',{
    kind:'stage',id:'5',changes:{scheduled_at:'2027-01-01T09:00:00+09:00'},
  });
  assert.deepEqual(change.values,['2027-01-01T09:00:00+09:00',null,'5']);
  assert.equal(managementChange('PATCH',{kind:'stage',id:'5',changes:{scheduled_on:'2027-02-30'}}),null);
});

test('submitted links are private metadata with validated Google hosts', () => {
  const document = {name:' 이력서 ',url:'https://drive.google.com/file/d/demo/view'};
  const add = managementChange('PATCH',{kind:'document',id:'5',changes:{document}});
  assert.match(add.statement,/jsonb_set\(legacy_properties, '\{submitted_documents\}'/);
  const [saved] = JSON.parse(add.values[1]);
  assert.equal(saved.name,'이력서');
  assert.equal(saved.url,document.url);
  assert.equal(add.values[0],saved.id);
  const remove = managementChange('PATCH',{kind:'document',id:'5',changes:{remove:saved.id}});
  assert.deepEqual(remove.values,[saved.id,'[]','5']);
  for (const url of ['http://drive.google.com/file', 'https://drive.google.com.evil.test/file',
    'https://user@drive.google.com/file', 'javascript:alert(1)']) {
    assert.equal(managementChange('PATCH',{kind:'document',id:'5',changes:{document:{...document,url}}}),null);
  }
  const create = managementChange('POST',{kind:'document',changes:{job_id:'5',document}});
  assert.match(create.statement,/INSERT INTO applications \(job_id, legacy_properties\)/);
  assert.deepEqual(JSON.parse(create.values[1]),saved);
});

test('retrying a first submitted link updates the existing application', async () => {
  const document = {name:'이력서',url:'https://drive.google.com/file/d/demo/view'};
  const body = {kind:'document',changes:{job_id:'5',document}};
  const calls = [];
  let released = false;
  const db = {connect:async () => ({
    async query(sql, values) {
      calls.push({sql,values});
      return {rows:sql.includes('FROM applications WHERE') || sql.startsWith('UPDATE') ? [{id:'9'}] : []};
    },
    release() { released = true; },
  })};
  const record = await writeManagement(db,'POST',body,managementChange('POST',body));
  assert.deepEqual(record,{id:'9'});
  assert.equal(calls[0].sql,'BEGIN');
  assert.match(calls[1].sql,/pg_advisory_xact_lock/);
  assert.match(calls[3].sql,/^UPDATE applications/);
  assert.equal(calls[3].values.at(-1),'9');
  assert.equal(calls[4].sql,'COMMIT');
  assert.equal(released,true);
});
