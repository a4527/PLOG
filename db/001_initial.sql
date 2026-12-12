BEGIN;

CREATE TABLE companies (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    normalized_name text NOT NULL UNIQUE CHECK (btrim(normalized_name) <> '')
);

CREATE TABLE job_postings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    company_id bigint REFERENCES companies,
    title text NOT NULL CHECK (btrim(title) <> ''),
    role_name text,
    role_category text,
    location text,
    employment_type text,
    recruitment_method text,
    experience_condition text,
    experience_type text CHECK (experience_type IN ('entry', 'mixed', 'experienced', 'unrestricted')),
    entry_eligible boolean,
    starts_on date,
    deadline_date date,
    deadline_at timestamptz,
    recruitment_status text NOT NULL DEFAULT 'unknown'
        CHECK (recruitment_status IN ('unknown', 'open', 'closed')),
    verification_status text NOT NULL DEFAULT 'unknown'
        CHECK (verification_status IN ('unknown', 'verified')),
    last_verified_at timestamptz,
    last_verified_on date,
    notion_page_id uuid UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (company_id IS NOT NULL OR notion_page_id IS NOT NULL),
    CHECK (deadline_date IS NULL OR deadline_at IS NULL),
    CHECK (entry_eligible IS DISTINCT FROM true OR experience_type IS DISTINCT FROM 'experienced')
);

CREATE INDEX job_postings_company ON job_postings (company_id);
CREATE INDEX job_postings_status_verified ON job_postings (recruitment_status, last_verified_at);

CREATE TABLE job_sources (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id bigint NOT NULL REFERENCES job_postings ON DELETE CASCADE,
    platform text,
    external_id text,
    source_url text NOT NULL,
    normalized_url text NOT NULL,
    verified_at timestamptz,
    UNIQUE (job_id, normalized_url),
    CHECK (external_id IS NULL OR platform IS NOT NULL)
);

CREATE INDEX job_sources_normalized_url ON job_sources (normalized_url);
CREATE INDEX job_sources_platform_external_id ON job_sources (platform, external_id)
    WHERE external_id IS NOT NULL;

CREATE TABLE applications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id bigint REFERENCES job_postings ON DELETE RESTRICT,
    company_name text,
    source_url text,
    status text,
    stage_label text,
    applied_on date,
    applied_at timestamptz,
    interested boolean,
    notes text,
    notion_page_id uuid UNIQUE,
    legacy_properties jsonb NOT NULL DEFAULT '{}',
    CHECK (job_id IS NOT NULL OR nullif(btrim(company_name), '') IS NOT NULL),
    CHECK (applied_on IS NULL OR applied_at IS NULL)
);

CREATE INDEX applications_job ON applications (job_id);

CREATE TABLE application_stages (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id bigint REFERENCES applications ON DELETE RESTRICT,
    name text NOT NULL CHECK (btrim(name) <> ''),
    result text,
    completed boolean,
    scheduled_on date,
    scheduled_at timestamptz,
    ends_on date,
    ends_at timestamptz,
    notes text,
    notion_page_id uuid UNIQUE,
    legacy_properties jsonb NOT NULL DEFAULT '{}',
    CHECK (scheduled_on IS NULL OR scheduled_at IS NULL),
    CHECK (ends_on IS NULL OR ends_at IS NULL)
);

CREATE INDEX application_stages_application ON application_stages (application_id);

-- Standalone calendar rows and rows with multiple Notion relations both survive import.
CREATE TABLE stage_application_links (
    stage_id bigint REFERENCES application_stages ON DELETE CASCADE,
    application_id bigint REFERENCES applications ON DELETE RESTRICT,
    PRIMARY KEY (stage_id, application_id)
);

CREATE TABLE competencies (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    normalized_name text NOT NULL UNIQUE
);

CREATE TABLE job_competencies (
    job_id bigint REFERENCES job_postings ON DELETE CASCADE,
    competency_id bigint REFERENCES competencies,
    priority smallint NOT NULL CHECK (priority BETWEEN 1 AND 3),
    PRIMARY KEY (job_id, competency_id)
);

CREATE TABLE technologies (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    normalized_name text NOT NULL UNIQUE,
    category text NOT NULL
);

CREATE TABLE job_technologies (
    job_id bigint REFERENCES job_postings ON DELETE CASCADE,
    technology_id bigint REFERENCES technologies,
    PRIMARY KEY (job_id, technology_id)
);

CREATE TABLE job_responsibilities (
    job_id bigint REFERENCES job_postings ON DELETE CASCADE,
    name text NOT NULL,
    category text NOT NULL,
    PRIMARY KEY (job_id, name)
);

CREATE TABLE job_talent_keywords (
    job_id bigint REFERENCES job_postings ON DELETE CASCADE,
    name text NOT NULL,
    PRIMARY KEY (job_id, name)
);

CREATE TABLE ingestion_runs (
    run_id text PRIMARY KEY,
    request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
    result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE VIEW v_jobs AS
SELECT j.*,
    CASE
        WHEN recruitment_status = 'open' AND (
            deadline_at <= now() OR deadline_date < (now() AT TIME ZONE 'Asia/Seoul')::date
        ) THEN 'closed'
        ELSE recruitment_status
    END AS effective_status,
    (verification_status = 'verified' AND recruitment_status = 'open' AND (
        deadline_at > now() OR deadline_date >= (now() AT TIME ZONE 'Asia/Seoul')::date
    )) IS TRUE AS is_active
FROM job_postings j;

CREATE VIEW v_job_summary AS
SELECT count(*)::int AS total,
    count(*) FILTER (WHERE verification_status = 'verified')::int AS verified,
    count(*) FILTER (WHERE verification_status <> 'verified')::int AS unverified,
    count(*) FILTER (WHERE is_active)::int AS active,
    count(*) FILTER (WHERE verification_status = 'verified' AND entry_eligible)::int AS entry_eligible,
    count(*) FILTER (WHERE verification_status = 'verified' AND experience_type = 'experienced')::int AS experienced,
    count(*) FILTER (WHERE verification_status = 'verified' AND recruitment_status = 'open'
        AND deadline_date IS NULL AND deadline_at IS NULL)::int AS active_unknown,
    count(*) FILTER (WHERE verification_status = 'verified' AND EXISTS (
        SELECT 1 FROM job_competencies jc WHERE jc.job_id = v_jobs.id
    ))::int AS competency_coverage,
    count(*) FILTER (WHERE verification_status = 'verified' AND EXISTS (
        SELECT 1 FROM job_technologies jt WHERE jt.job_id = v_jobs.id
    ))::int AS technology_coverage
FROM v_jobs;

CREATE VIEW v_role_statistics AS
SELECT role_category AS name, count(*)::int AS count,
    count(*) FILTER (WHERE is_active)::int AS active_count
FROM v_jobs WHERE verification_status = 'verified' AND role_category IS NOT NULL
GROUP BY role_category;

CREATE VIEW v_competency_statistics AS
SELECT c.id, c.name, count(*)::int AS count,
    count(*) FILTER (WHERE priority = 3)::int AS required,
    count(*) FILTER (WHERE priority = 2)::int AS preferred,
    count(*) FILTER (WHERE priority = 1)::int AS mentioned,
    count(*) FILTER (WHERE j.is_active)::int AS active_count,
    count(*) FILTER (WHERE j.entry_eligible)::int AS entry_count,
    count(*) FILTER (WHERE j.experience_type = 'experienced')::int AS experienced_count
FROM v_jobs j JOIN job_competencies jc ON jc.job_id = j.id
JOIN competencies c ON c.id = jc.competency_id
WHERE j.verification_status = 'verified'
GROUP BY c.id, c.name;

CREATE VIEW v_technology_statistics AS
SELECT t.id, t.name, t.category, count(*)::int AS count,
    count(*) FILTER (WHERE j.is_active)::int AS active_count,
    count(*) FILTER (WHERE j.entry_eligible)::int AS entry_count,
    count(*) FILTER (WHERE j.experience_type = 'experienced')::int AS experienced_count
FROM v_jobs j JOIN job_technologies jt ON jt.job_id = j.id
JOIN technologies t ON t.id = jt.technology_id
WHERE j.verification_status = 'verified'
GROUP BY t.id, t.name, t.category;

CREATE VIEW v_responsibility_statistics AS
SELECT r.category AS name, count(DISTINCT r.job_id)::int AS count,
    count(DISTINCT r.job_id) FILTER (WHERE j.is_active)::int AS active_count
FROM job_responsibilities r JOIN v_jobs j ON j.id = r.job_id
WHERE j.verification_status = 'verified'
GROUP BY r.category;

CREATE VIEW v_talent_statistics AS
SELECT k.name, count(*)::int AS count,
    count(*) FILTER (WHERE j.is_active)::int AS active_count
FROM job_talent_keywords k JOIN v_jobs j ON j.id = k.job_id
WHERE j.verification_status = 'verified'
GROUP BY k.name;

CREATE VIEW v_platform_statistics AS
SELECT s.platform AS name, count(DISTINCT j.id)::int AS count,
    count(DISTINCT j.id) FILTER (WHERE j.is_active)::int AS active_count
FROM job_sources s JOIN v_jobs j ON j.id = s.job_id
WHERE j.verification_status = 'verified' AND s.platform IS NOT NULL
GROUP BY s.platform;

CREATE VIEW v_application_status AS
SELECT a.id AS application_id, a.job_id, coalesce(c.name, a.company_name) AS company_name,
    a.status, a.stage_label, a.applied_on, a.applied_at, a.interested,
    s.id AS stage_id, s.name AS stage_name, s.result, s.scheduled_on, s.scheduled_at, s.completed
FROM applications a
LEFT JOIN job_postings j ON j.id = a.job_id
LEFT JOIN companies c ON c.id = j.company_id
LEFT JOIN application_stages s ON s.application_id = a.id OR EXISTS (
    SELECT 1 FROM stage_application_links l WHERE l.stage_id = s.id AND l.application_id = a.id
);

CREATE VIEW v_recruitment_calendar AS
SELECT 'deadline'::text AS kind, id AS event_id, id AS job_id, NULL::bigint AS application_id,
    title AS name, deadline_date AS event_on, deadline_at AS event_at, NULL::boolean AS completed
FROM job_postings WHERE deadline_date IS NOT NULL OR deadline_at IS NOT NULL
UNION ALL
SELECT 'applied', id, job_id, id, '지원', applied_on, applied_at, true
FROM applications WHERE applied_on IS NOT NULL OR applied_at IS NOT NULL
UNION ALL
SELECT 'stage', s.id, a.job_id, s.application_id, s.name, s.scheduled_on, s.scheduled_at, s.completed
FROM application_stages s LEFT JOIN applications a ON a.id = s.application_id
WHERE s.scheduled_on IS NOT NULL OR s.scheduled_at IS NOT NULL;

COMMIT;
