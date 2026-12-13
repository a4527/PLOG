-- Run as the database owner after the numbered migrations, then set login passwords separately.
BEGIN;

DO $roles$
DECLARE
    role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['plog_prod_reader', 'plog_prod_manager', 'plog_prod_automation'] LOOP
        IF to_regrole(role_name) IS NULL THEN
            EXECUTE format('CREATE ROLE %I LOGIN', role_name);
        END IF;
    END LOOP;
END
$roles$;

GRANT USAGE ON SCHEMA public TO plog_prod_reader, plog_prod_manager, plog_prod_automation;

GRANT SELECT ON companies, job_sources, job_competencies, competencies, job_technologies, technologies,
    job_responsibilities, job_talent_keywords, v_jobs, v_job_summary, v_role_statistics,
    v_responsibility_statistics, v_talent_statistics, v_platform_statistics, v_technology_statistics,
    v_competency_statistics TO plog_prod_reader;

GRANT SELECT ON applications, application_stages, stage_application_links, companies, job_postings,
    v_recruitment_calendar TO plog_prod_manager;
GRANT SELECT, INSERT, DELETE ON management_sessions, management_login_windows TO plog_prod_manager;
GRANT UPDATE ON management_login_windows TO plog_prod_manager;
GRANT SELECT, INSERT, UPDATE ON workspace_tag_options, job_manual_values TO plog_prod_manager;
GRANT INSERT (job_id, company_name, status, stage_label, applied_on, applied_at, interested, notes, legacy_properties),
    UPDATE (status, stage_label, applied_on, applied_at, interested, notes, legacy_properties)
    ON applications TO plog_prod_manager;
GRANT INSERT (application_id, name, completed, result, scheduled_on, scheduled_at, notes),
    UPDATE (name, completed, result, scheduled_on, scheduled_at, notes)
    ON application_stages TO plog_prod_manager;

GRANT SELECT ON companies, job_postings, job_sources, v_jobs, competencies, technologies,
    job_competencies, job_technologies, job_responsibilities, job_talent_keywords, ingestion_runs
    TO plog_prod_automation;
GRANT INSERT ON companies, competencies, technologies, job_competencies, job_technologies,
    job_responsibilities, job_talent_keywords, ingestion_runs TO plog_prod_automation;
GRANT UPDATE (priority) ON job_competencies TO plog_prod_automation;
GRANT INSERT (company_id, title, role_name, role_category, location, employment_type,
    experience_condition, experience_type, entry_eligible, starts_on, deadline_date, deadline_at,
    recruitment_status, verification_status, last_verified_at, recruitment_round),
    UPDATE (company_id, title, role_name, role_category, location, employment_type,
    experience_condition, experience_type, entry_eligible, starts_on, deadline_date, deadline_at,
    recruitment_status, verification_status, last_verified_at, recruitment_round, updated_at)
    ON job_postings TO plog_prod_automation;
GRANT INSERT (job_id, platform, external_id, source_url, normalized_url, verified_at),
    UPDATE (platform, external_id, verified_at) ON job_sources TO plog_prod_automation;

GRANT SELECT, INSERT ON daily_runs TO plog_prod_automation;
GRANT SELECT, INSERT, UPDATE ON job_tasks TO plog_prod_automation;
GRANT SELECT ON v_daily_workflow, v_workflow_backlog, v_workflow_failures TO plog_prod_automation, plog_prod_manager;

COMMIT;
