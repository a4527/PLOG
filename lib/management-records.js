const id = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= 9223372036854775807n;

const short = value => value === null || (typeof value === 'string' && value.length <= 160);
const notes = value => value === null || (typeof value === 'string' && value.length <= 120000);
const checkbox = value => value === true || value === false || value === null;

function dateOnly(value) {
  return value === null || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value.slice(0, 4) !== '0000' && !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value));
}

function dateTime(value) {
  return value === null || (typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    dateOnly(value.slice(0, 10)) && !Number.isNaN(Date.parse(value)));
}

const definitions = {
  application: {
    table: 'applications',
    writable: { status: short, stage_label: short, applied_on: dateOnly, applied_at: dateTime, interested: checkbox, notes },
    create: { job_id: id, company_name: value => typeof value === 'string' && Boolean(value.trim()) && short(value) },
    dates: [['applied_on', 'applied_at']],
  },
  stage: {
    table: 'application_stages',
    writable: { name: value => typeof value === 'string' && Boolean(value.trim()) && short(value),
      result: short, completed: checkbox, scheduled_on: dateOnly, scheduled_at: dateTime, notes },
    create: { application_id: id },
    dates: [['scheduled_on', 'scheduled_at']],
  },
};

export async function readManagement(db) {
  const { rows: [record] } = await db.query(`
    SELECT coalesce((SELECT jsonb_agg(r ORDER BY r.id::bigint DESC) FROM (
        SELECT a.id::text, a.job_id::text, coalesce(c.name, a.company_name) AS company,
            j.title, a.status, a.stage_label, a.notes, a.interested, a.applied_on, a.applied_at,
            CASE WHEN jsonb_typeof(a.legacy_properties->'attachments') = 'array'
                 THEN jsonb_array_length(a.legacy_properties->'attachments') ELSE 0 END AS attachment_count
        FROM applications a
        LEFT JOIN job_postings j ON a.job_id = j.id LEFT JOIN companies c ON c.id = j.company_id
    ) r), '[]'::jsonb) AS applications,
    coalesce((SELECT jsonb_agg(r ORDER BY r.id::bigint DESC) FROM (
        SELECT s.id::text, s.name, s.result, s.completed, s.scheduled_on, s.scheduled_at, s.notes,
            coalesce((SELECT jsonb_agg(link.application_id::text) FROM (
                SELECT l.application_id FROM stage_application_links l WHERE l.stage_id = s.id
                UNION SELECT s.application_id WHERE s.application_id IS NOT NULL
            ) link), '[]'::jsonb) AS application_ids
        FROM application_stages s
    ) r), '[]'::jsonb) AS stages,
    coalesce((SELECT jsonb_agg(r ORDER BY r.event_date, r.kind, r.event_id::bigint) FROM (
        SELECT kind, event_id::text, name, event_on, event_at, completed,
            coalesce(event_on, (event_at AT TIME ZONE 'Asia/Seoul')::date) AS event_date
        FROM v_recruitment_calendar
    ) r), '[]'::jsonb) AS calendar`);
  return record;
}

export function managementChange(method, body) {
  if (!body || !Object.hasOwn(definitions, body.kind) ||
      !body.changes || typeof body.changes !== 'object' || Array.isArray(body.changes)) return null;
  const spec = definitions[body.kind];
  const create = method === 'POST';
  if (!create && !id(body.id)) return null;
  const allowed = create ? { ...spec.writable, ...spec.create } : spec.writable;
  const changes = Object.entries(body.changes);
  if (!changes.length || changes.some(([key, value]) => !Object.hasOwn(allowed, key) || !allowed[key](value))) return null;
  if (create && (body.kind === 'application'
    ? (!body.changes.job_id && !body.changes.company_name)
    : !body.changes.name)) return null;

  for (const [day, instant] of spec.dates) {
    if (body.changes[day] != null && body.changes[instant] != null) return null;
    if (body.changes[day] != null && !Object.hasOwn(body.changes, instant)) changes.push([instant, null]);
    if (body.changes[instant] != null && !Object.hasOwn(body.changes, day)) changes.push([day, null]);
  }

  const keys = changes.map(([key]) => key);
  const values = changes.map(([, value]) => value);
  const slots = keys.map((_, index) => '$' + (index + 1));
  const statement = create
    ? `INSERT INTO ${spec.table} (${keys.join(', ')}) VALUES (${slots.join(', ')}) RETURNING id::text`
    : `UPDATE ${spec.table} SET ${keys.map((key, index) => key + ' = ' + slots[index]).join(', ')}
       WHERE id = $${slots.length + 1} RETURNING id::text`;
  return { statement, values: create ? values : [...values, body.id] };
}
