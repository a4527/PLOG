CREATE TEMP TABLE notion_import ON COMMIT DROP AS
SELECT convert_from(decode('__NOTION_PAYLOAD_BASE64__', 'base64'), 'UTF8')::jsonb AS payload;

CREATE TEMP TABLE notion_jobs ON COMMIT DROP AS
SELECT r.*
FROM notion_import, jsonb_to_recordset(payload->'jobs') AS r(
    notion_id uuid, company text, company_key text, title text, role text, role_category text,
    location text, recruitment_method text, experience text, experience_type text,
    entry_eligible boolean, status text, verification text, deadline_date date, deadline_at timestamptz,
    verified_on date, verified_at timestamptz, created_at timestamptz,
    sources jsonb, competencies jsonb, technologies jsonb, responsibilities jsonb, talents jsonb
);

INSERT INTO companies (name, normalized_name)
SELECT DISTINCT ON (company_key) company, company_key
FROM notion_jobs WHERE company_key IS NOT NULL ORDER BY company_key, company
ON CONFLICT (normalized_name) DO NOTHING;

INSERT INTO job_postings (
    notion_page_id, company_id, title, role_name, role_category, location, recruitment_method,
    experience_condition, experience_type, entry_eligible, recruitment_status, verification_status,
    deadline_date, deadline_at, last_verified_on, last_verified_at, created_at
)
SELECT n.notion_id, c.id, n.title, n.role, n.role_category, n.location, n.recruitment_method,
    n.experience, n.experience_type, n.entry_eligible, n.status, n.verification,
    n.deadline_date, n.deadline_at, n.verified_on, n.verified_at, coalesce(n.created_at, now())
FROM notion_jobs n LEFT JOIN companies c ON c.normalized_name = n.company_key
ON CONFLICT (notion_page_id) DO NOTHING;

INSERT INTO job_sources (job_id, platform, source_url, normalized_url, verified_at)
SELECT j.id, s.platform, s.url, s.normalized_url, s.verified_at
FROM notion_jobs n JOIN job_postings j ON j.notion_page_id = n.notion_id
CROSS JOIN LATERAL jsonb_to_recordset(n.sources) AS s(platform text, url text, normalized_url text, verified_at timestamptz)
ON CONFLICT (job_id, normalized_url) DO NOTHING;

CREATE TEMP TABLE notion_competencies ON COMMIT DROP AS
SELECT n.notion_id, c.*
FROM notion_jobs n CROSS JOIN LATERAL jsonb_to_recordset(n.competencies) AS c(name text, key text, priority smallint);

INSERT INTO competencies (name, normalized_name)
SELECT DISTINCT ON (key) name, key FROM notion_competencies ORDER BY key, name
ON CONFLICT (normalized_name) DO NOTHING;

INSERT INTO job_competencies (job_id, competency_id, priority)
SELECT j.id, c.id, n.priority
FROM notion_competencies n JOIN job_postings j ON j.notion_page_id = n.notion_id
JOIN competencies c ON c.normalized_name = n.key
ON CONFLICT (job_id, competency_id) DO NOTHING;

CREATE TEMP TABLE notion_technologies ON COMMIT DROP AS
SELECT n.notion_id, t.*
FROM notion_jobs n CROSS JOIN LATERAL jsonb_to_recordset(n.technologies) AS t(name text, key text, category text);

INSERT INTO technologies (name, normalized_name, category)
SELECT DISTINCT ON (key) name, key, category FROM notion_technologies ORDER BY key, name
ON CONFLICT (normalized_name) DO NOTHING;

INSERT INTO job_technologies (job_id, technology_id)
SELECT j.id, t.id
FROM notion_technologies n JOIN job_postings j ON j.notion_page_id = n.notion_id
JOIN technologies t ON t.normalized_name = n.key
ON CONFLICT (job_id, technology_id) DO NOTHING;

INSERT INTO job_responsibilities (job_id, name, category)
SELECT j.id, r.name, r.category
FROM notion_jobs n JOIN job_postings j ON j.notion_page_id = n.notion_id
CROSS JOIN LATERAL jsonb_to_recordset(n.responsibilities) AS r(name text, category text)
ON CONFLICT (job_id, name) DO NOTHING;

INSERT INTO job_talent_keywords (job_id, name)
SELECT j.id, t.name
FROM notion_jobs n JOIN job_postings j ON j.notion_page_id = n.notion_id
CROSS JOIN LATERAL jsonb_array_elements_text(n.talents) AS t(name)
ON CONFLICT (job_id, name) DO NOTHING;

CREATE TEMP TABLE notion_applications ON COMMIT DROP AS
SELECT r.*
FROM notion_import, jsonb_to_recordset(payload->'applications') AS r(
    notion_id uuid, job_notion_id uuid, company text, source_url text, status text, stage text,
    notes text, applied_on date, applied_at timestamptz, interested boolean, metadata jsonb
);

INSERT INTO applications (
    notion_page_id, job_id, company_name, source_url, status, stage_label,
    notes, applied_on, applied_at, interested, legacy_properties
)
SELECT n.notion_id, j.id, n.company, n.source_url, n.status, n.stage,
    n.notes, n.applied_on, n.applied_at, n.interested, n.metadata
FROM notion_applications n LEFT JOIN job_postings j ON j.notion_page_id = n.job_notion_id
ON CONFLICT (notion_page_id) DO NOTHING;

CREATE TEMP TABLE notion_events ON COMMIT DROP AS
SELECT r.*
FROM notion_import, jsonb_to_recordset(payload->'events') AS r(
    notion_id uuid, name text, completed boolean, scheduled_on date, scheduled_at timestamptz,
    ends_on date, ends_at timestamptz, notes text, relations jsonb
);

INSERT INTO application_stages (
    notion_page_id, application_id, name, completed, scheduled_on, scheduled_at,
    ends_on, ends_at, notes
)
SELECT n.notion_id, a.id, n.name, n.completed, n.scheduled_on, n.scheduled_at,
    n.ends_on, n.ends_at, n.notes
FROM notion_events n LEFT JOIN applications a ON jsonb_array_length(n.relations) = 1
    AND a.notion_page_id = (n.relations->>0)::uuid
ON CONFLICT (notion_page_id) DO NOTHING;

INSERT INTO stage_application_links (stage_id, application_id)
SELECT s.id, a.id
FROM notion_events n JOIN application_stages s ON s.notion_page_id = n.notion_id
CROSS JOIN LATERAL jsonb_array_elements_text(n.relations) AS r(notion_id)
JOIN applications a ON a.notion_page_id = r.notion_id::uuid
ON CONFLICT DO NOTHING;

SELECT
    (SELECT count(*)::int FROM notion_jobs n JOIN job_postings j ON j.notion_page_id = n.notion_id) AS jobs,
    (SELECT count(*)::int FROM notion_applications n JOIN applications a ON a.notion_page_id = n.notion_id) AS applications,
    (SELECT count(*)::int FROM notion_events n JOIN application_stages s ON s.notion_page_id = n.notion_id) AS events,
    (SELECT count(*)::int FROM notion_events n JOIN application_stages s ON s.notion_page_id = n.notion_id
        JOIN stage_application_links l ON l.stage_id = s.id) AS relations,
    (SELECT count(*)::int FROM notion_applications n JOIN applications a ON a.notion_page_id = n.notion_id
        WHERE n.notes IS NOT NULL AND n.notes = a.notes) +
    (SELECT count(*)::int FROM notion_events n JOIN application_stages s ON s.notion_page_id = n.notion_id
        WHERE n.notes IS NOT NULL AND n.notes = s.notes) AS matching_notes;
