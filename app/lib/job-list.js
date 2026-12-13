const sorting = new Map([
  ['latest', 'created_at DESC'],
  ['deadline', 'sort_deadline ASC NULLS LAST'],
  ['company', 'company_name ASC, title ASC'],
]);

export function jobListParams(query) {
  const { q = '', status = 'all', verification = 'all', eligible = 'all', sort = 'latest', page = '1', experience = '', method = '', platform = '', deadline = '' } = query;
  if (typeof q !== 'string' || q.length > 120 ||
      !['all', 'open', 'active', 'closed', 'unknown'].includes(status) ||
      !['all', 'verified', 'unknown'].includes(verification) ||
      !['all', 'yes', 'no', 'unknown'].includes(eligible) ||
      [experience, method, platform].some(value => typeof value !== 'string' || value.length > 240) ||
      typeof deadline !== 'string' || (deadline !== '' &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline.startsWith('0000') ||
          !Number.isFinite(Date.parse(deadline)) || !new Date(deadline).toISOString().startsWith(deadline))) ||
      !sorting.has(sort) || typeof page !== 'string' || !/^[1-9][0-9]{0,4}$/.test(page)) {
    return null;
  }
  return { q: q.trim(), status, verification, eligible, sort, page: Number(page), experience, method, platform, deadline };
}

export function jobListQuery(filters) {
  const pageSize = 15;
  const order = sorting.get(filters.sort) + ', id DESC';
  return {
    text: `
      WITH candidates AS (
          SELECT j.id, c.name AS company_name, j.title, j.role_name, j.experience_condition,
              j.entry_eligible, j.effective_status, j.verification_status, j.deadline_date, j.deadline_at,
              j.created_at, j.recruitment_method, source.source_url,
              CASE WHEN j.platform_is_manual THEN j.manual_platform ELSE source.platform END AS platform,
              j.deadline_is_manual,
              coalesce(j.deadline_at, ((j.deadline_date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')) AS sort_deadline
          FROM v_jobs j JOIN companies c ON c.id = j.company_id
          LEFT JOIN LATERAL (
              SELECT s.source_url, s.platform FROM job_sources s
              WHERE s.job_id = j.id AND s.source_url ~* '^https?://'
              ORDER BY (s.platform IS NOT NULL) DESC, s.verified_at DESC NULLS LAST, s.id ASC
              LIMIT 1
          ) source ON true
          WHERE j.role_name IS NOT NULL
            AND ($1 = '' OR strpos(lower(concat_ws(' ', c.name, j.title, j.role_name)), lower($1)) > 0)
            AND ($2 = 'all' OR ($2 = 'active' AND j.is_active) OR j.effective_status = $2)
            AND ($3 = 'all' OR j.verification_status = $3)
            AND ($4 = 'all' OR ($4 = 'yes' AND j.entry_eligible IS TRUE)
                OR ($4 = 'no' AND j.entry_eligible IS FALSE)
                OR ($4 = 'unknown' AND j.entry_eligible IS NULL))
      ), matching AS (
          SELECT * FROM candidates
          WHERE ($7 = '' OR experience_condition = $7)
            AND ($8 = '' OR recruitment_method = $8)
            AND ($9 = '' OR platform = $9)
            AND (nullif($10, '')::date IS NULL OR
                coalesce((deadline_at AT TIME ZONE 'Asia/Seoul')::date, deadline_date) = nullif($10, '')::date)
      ), numbered AS (
          SELECT *, row_number() OVER (ORDER BY ${order}) AS position FROM matching
          ORDER BY ${order} LIMIT $5 OFFSET $6
      )
      SELECT (SELECT count(*)::int FROM matching) AS total,
          (SELECT jsonb_build_object(
              'experience', coalesce(jsonb_agg(DISTINCT experience_condition ORDER BY experience_condition)
                FILTER (WHERE experience_condition IS NOT NULL), '[]'::jsonb),
              'method', coalesce(jsonb_agg(DISTINCT recruitment_method ORDER BY recruitment_method)
                FILTER (WHERE recruitment_method IS NOT NULL), '[]'::jsonb),
              'platform', coalesce(jsonb_agg(DISTINCT platform ORDER BY platform)
                FILTER (WHERE platform IS NOT NULL), '[]'::jsonb)
          ) FROM candidates) AS options,
          coalesce(jsonb_agg(jsonb_build_object(
              'id', j.id::text, 'company', j.company_name, 'title', j.title, 'role', j.role_name,
              'experience', j.experience_condition, 'entryEligible', j.entry_eligible,
              'status', j.effective_status, 'verification', j.verification_status,
              'deadlineDate', j.deadline_date, 'deadlineAt', j.deadline_at, 'deadlineManual', j.deadline_is_manual,
              'sourceUrl', j.source_url, 'platform', j.platform, 'recruitmentMethod', j.recruitment_method
          ) ORDER BY j.position), '[]'::jsonb) AS jobs
      FROM numbered j`,
    values: [filters.q, filters.status, filters.verification, filters.eligible, pageSize, (filters.page - 1) * pageSize,
      filters.experience ?? '', filters.method ?? '', filters.platform ?? '', filters.deadline ?? ''],
    pageSize,
  };
}

export async function readJobList(db, filters) {
  const { text, values, pageSize } = jobListQuery(filters);
  const { rows: [row] } = await db.query(text, values);
  return { ...row, page: filters.page, pageSize };
}
