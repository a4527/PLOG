import { normalizeTech, technologyCategory } from './job-taxonomy.js';

export const dashboardSql = `
WITH scoped_jobs AS (
    SELECT id, entry_eligible, experience_type, experience_condition
    FROM v_jobs
    WHERE verification_status = 'verified' AND (NOT $1::boolean OR is_active)
), skill_mentions AS (
    SELECT jc.job_id, c.name, jc.priority
    FROM scoped_jobs j JOIN job_competencies jc ON jc.job_id = j.id
    JOIN competencies c ON c.id = jc.competency_id
    UNION ALL
    SELECT jt.job_id, t.name, 1
    FROM scoped_jobs j JOIN job_technologies jt ON jt.job_id = j.id
    JOIN technologies t ON t.id = jt.technology_id
), years AS (
    SELECT CASE
        WHEN entry_eligible THEN '신입 가능'
        WHEN experience_type = 'experienced' THEN coalesce(
            '경력 ' || (regexp_match(experience_condition, '([0-9]+)년'))[1] || '년 이상',
            '경력 연차 미상'
        )
        ELSE '미확인'
    END AS name FROM scoped_jobs
), experience AS (
    SELECT name, count(*)::int AS count FROM years GROUP BY name
), coverage AS (
    SELECT count(*)::int AS verified,
        count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM job_responsibilities r WHERE r.job_id = j.id
        ))::int AS duties,
        count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM job_talent_keywords k WHERE k.job_id = j.id
        ))::int AS traits,
        count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM job_competencies c WHERE c.job_id = j.id
        ))::int AS competencies,
        count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM job_technologies t WHERE t.job_id = j.id
        ))::int AS technologies
    FROM scoped_jobs j
)
SELECT to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS "asOf",
    to_jsonb(summary) AS summary, to_jsonb(coverage) AS coverage,
    coalesce((SELECT jsonb_agg(e) FROM experience e), '[]') AS experience,
    coalesce((SELECT jsonb_agg(v) FROM v_role_statistics v), '[]') AS roles,
    coalesce((SELECT jsonb_agg(v) FROM v_responsibility_statistics v), '[]') AS duties,
    coalesce((SELECT jsonb_agg(v) FROM v_talent_statistics v), '[]') AS traits,
    coalesce((SELECT jsonb_agg(v) FROM v_platform_statistics v), '[]') AS platforms,
    coalesce((SELECT jsonb_agg(v) FROM v_technology_statistics v), '[]') AS technologies,
    coalesce((SELECT jsonb_agg(v) FROM v_competency_statistics v), '[]') AS competencies,
    coalesce((SELECT jsonb_agg(m) FROM skill_mentions m), '[]') AS "skillMentions"
FROM v_job_summary summary CROSS JOIN coverage
`;

const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko');

function frequency(rows, active) {
  return rows
    .map(row => ({ name: row.name, count: active ? row.active_count : row.count }))
    .filter(row => row.count > 0)
    .sort(byCount);
}

function groupSkills(mentions) {
  const jobs = new Map();
  for (const { job_id, name, priority } of mentions) {
    const displayName = normalizeTech(name);
    const key = displayName.toLowerCase();
    const entries = jobs.get(job_id) ?? new Map();
    const current = entries.get(key);
    if (!current || current.priority < priority) entries.set(key, { displayName, priority });
    jobs.set(job_id, entries);
  }

  const groups = new Map();
  for (const entries of jobs.values()) {
    const seen = new Set();
    for (const [key, { displayName, priority }] of entries) {
      const category = technologyCategory(displayName);
      const group = groups.get(category) ?? { name: category, count: 0, skills: new Map() };
      const skill = group.skills.get(key) ?? { name: displayName, required: 0, preferred: 0, mentioned: 0 };
      skill[{ 3: 'required', 2: 'preferred', 1: 'mentioned' }[priority]]++;
      group.skills.set(key, skill);
      groups.set(category, group);
      seen.add(category);
    }
    for (const category of seen) groups.get(category).count++;
  }

  const skillCount = skill => skill.required + skill.preferred + skill.mentioned;
  return {
    jobsWithSkills: jobs.size,
    groups: [...groups.values()].map(group => ({
      name: group.name,
      count: group.count,
      skills: [...group.skills.values()].sort((a, b) => skillCount(b) - skillCount(a) || a.name.localeCompare(b.name, 'ko')),
    })).sort(byCount),
  };
}

export async function readDashboard(db, active) {
  const { rows: [row] } = await db.query(dashboardSql, [active]);
  const skills = groupSkills(row.skillMentions);
  return {
    asOf: row.asOf,
    totals: {
      all: row.summary.total,
      verified: row.summary.verified,
      unverified: row.summary.unverified,
      active: row.summary.active,
      activeUnknown: row.summary.active_unknown,
    },
    coverage: { ...row.coverage, skills: skills.jobsWithSkills },
    experience: row.experience.sort(byCount),
    roles: frequency(row.roles, active),
    duties: frequency(row.duties, active),
    traits: frequency(row.traits, active),
    platforms: frequency(row.platforms, active),
    technologies: frequency(row.technologies, active),
    competencies: frequency(row.competencies, active),
    skillGroups: skills.groups,
  };
}
