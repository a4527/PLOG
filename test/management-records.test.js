import test from 'node:test';
import assert from 'node:assert/strict';
import { managementChange } from '../lib/management-records.js';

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
