BEGIN;

CREATE TABLE IF NOT EXISTS workspace_tag_options (
    field text NOT NULL CHECK (field IN ('status','stage_label','experience','method','platform')),
    label text NOT NULL CHECK (btrim(label) <> '' AND char_length(label) <= 160),
    color text NOT NULL CHECK (color IN ('neutral','blue','green','purple','red','amber','pink')),
    PRIMARY KEY (field, label)
);

CREATE TABLE IF NOT EXISTS job_manual_values (
    job_id bigint PRIMARY KEY REFERENCES job_postings ON DELETE CASCADE,
    fields jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(fields) = 'object')
);

DO $$
DECLARE manager text;
BEGIN
    FOREACH manager IN ARRAY ARRAY['plog_preview_manager','plog_prod_manager'] LOOP
        IF to_regrole(manager) IS NOT NULL THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON workspace_tag_options, job_manual_values TO %I', manager);
        END IF;
    END LOOP;
END;
$$;

CREATE OR REPLACE VIEW v_jobs AS
WITH effective AS (
    SELECT
        j.id, j.company_id, j.title, j.role_name, j.role_category, j.location, j.employment_type,
        CASE WHEN m.fields ? 'method' THEN m.fields->>'method' ELSE j.recruitment_method END AS recruitment_method,
        CASE WHEN m.fields ? 'experience' THEN m.fields->>'experience' ELSE j.experience_condition END AS experience_condition,
        j.experience_type, j.entry_eligible, j.starts_on,
        CASE WHEN m.fields ? 'deadline' THEN (m.fields->'deadline'->>'date')::date ELSE j.deadline_date END AS deadline_date,
        CASE WHEN m.fields ? 'deadline' THEN (m.fields->'deadline'->>'at')::timestamptz ELSE j.deadline_at END AS deadline_at,
        j.recruitment_status, j.verification_status, j.last_verified_at, j.last_verified_on,
        j.notion_page_id, j.created_at, j.updated_at,
        coalesce(m.fields, '{}'::jsonb) AS manual
    FROM job_postings j LEFT JOIN job_manual_values m ON m.job_id = j.id
)
SELECT id, company_id, title, role_name, role_category, location, employment_type, recruitment_method,
    experience_condition, experience_type, entry_eligible, starts_on, deadline_date, deadline_at,
    recruitment_status, verification_status, last_verified_at, last_verified_on, notion_page_id, created_at, updated_at,
    CASE WHEN recruitment_status = 'open' AND
        (deadline_at <= now() OR deadline_date < (now() AT TIME ZONE 'Asia/Seoul')::date)
        THEN 'closed' ELSE recruitment_status END AS effective_status,
    (verification_status = 'verified' AND recruitment_status = 'open' AND
        (deadline_at > now() OR deadline_date >= (now() AT TIME ZONE 'Asia/Seoul')::date)) IS TRUE AS is_active,
    manual->>'platform' AS manual_platform,
    manual ? 'platform' AS platform_is_manual,
    manual ? 'deadline' AS deadline_is_manual
FROM effective;

CREATE OR REPLACE VIEW v_recruitment_calendar AS
SELECT 'deadline'::text AS kind, id AS event_id, id AS job_id, NULL::bigint AS application_id,
    title AS name, deadline_date AS event_on, deadline_at AS event_at, NULL::boolean AS completed
FROM v_jobs WHERE deadline_date IS NOT NULL OR deadline_at IS NOT NULL
UNION ALL
SELECT 'applied', id, job_id, id, '지원', applied_on, applied_at, true
FROM applications WHERE applied_on IS NOT NULL OR applied_at IS NOT NULL
UNION ALL
SELECT 'stage', s.id, a.job_id, s.application_id, s.name, s.scheduled_on, s.scheduled_at, s.completed
FROM application_stages s LEFT JOIN applications a ON a.id = s.application_id
WHERE s.scheduled_on IS NOT NULL OR s.scheduled_at IS NOT NULL;

CREATE OR REPLACE VIEW v_platform_statistics AS
SELECT src.platform AS name, count(DISTINCT j.id)::int AS count,
    count(DISTINCT j.id) FILTER (WHERE j.is_active)::int AS active_count
FROM v_jobs j
JOIN LATERAL (
    SELECT platform FROM job_sources WHERE job_id = j.id AND NOT j.platform_is_manual
    UNION ALL SELECT j.manual_platform WHERE j.platform_is_manual
) src ON true
WHERE j.verification_status = 'verified' AND src.platform IS NOT NULL
GROUP BY src.platform;

COMMIT;
