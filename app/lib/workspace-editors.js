import { dateOnly, dateTime, id } from './management-records.js';

const jobTags = ['experience', 'method', 'platform'];
const tagFields = ['status', 'stage_label', ...jobTags];
const colors = ['neutral', 'blue', 'green', 'purple', 'red', 'amber', 'pink'];
const label = value => typeof value === 'string' && !!value.trim() && value.length <= 160;

export function workspaceChange(method, {kind, id:jobId, changes}) {
  if (method !== 'PATCH' || !changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
  const {field, value} = changes;
  if (kind === 'tag-option') {
    if (!tagFields.includes(field) || !label(changes.label) || !colors.includes(changes.color) ||
        (field === 'status' && ['미지원','미지정'].includes(changes.label.trim()))) return null;
    return {
      statement: `INSERT INTO workspace_tag_options (field, label, color) VALUES ($1, $2, $3)
        ON CONFLICT (field, label) DO UPDATE SET color = excluded.color RETURNING label AS id`,
      values:[field, changes.label.trim(), changes.color],
    };
  }
  if (!id(jobId) || ![...jobTags, 'deadline'].includes(field)) return null;
  if (changes.automatic === true) {
    if (field !== 'deadline' || Object.hasOwn(changes, 'value')) return null;
    return {
      statement: `UPDATE job_manual_values SET fields = fields - $2::text
        WHERE job_id = $1 RETURNING job_id::text AS id`,
      values:[jobId,field],
    };
  }
  if (field === 'deadline') {
    if (value !== null && (!value || typeof value !== 'object' || Array.isArray(value) ||
        !dateOnly(value.date) || !dateTime(value.at) || (value.date === null) === (value.at === null))) return null;
  } else if (value !== null && !label(value)) return null;
  const saved = field === 'deadline' && value !== null ? {date:value.date,at:value.at}
    : typeof value === 'string' ? value.trim() : value;
  return {
    statement: `INSERT INTO job_manual_values (job_id,fields) VALUES ($1,jsonb_build_object($2::text,$3::jsonb))
      ON CONFLICT (job_id) DO UPDATE SET fields = job_manual_values.fields || excluded.fields
      RETURNING job_id::text AS id`,
    values:[jobId,field,JSON.stringify(saved)],
  };
}
