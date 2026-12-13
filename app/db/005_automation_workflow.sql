BEGIN;

CREATE TABLE IF NOT EXISTS daily_runs (
    run_date date PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS job_tasks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_date date NOT NULL REFERENCES daily_runs,
    kind text NOT NULL CHECK (kind IN ('search','candidate','existing')),
    dedup_key text NOT NULL,
    target_url text,
    job_id bigint REFERENCES job_postings,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','running','retry_wait','blocked','skipped','completed')),
    available_at timestamptz NOT NULL DEFAULT now(),
    retries smallint NOT NULL DEFAULT 0,
    lease_token uuid,
    lease_expires_at timestamptz,
    prepared jsonb,
    prepared_on date,
    result jsonb,
    last_error text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (run_date, kind, dedup_key),
    CHECK ((status = 'running') = (lease_token IS NOT NULL)),
    CHECK ((lease_token IS NULL) = (lease_expires_at IS NULL)),
    CHECK ((prepared IS NULL) = (prepared_on IS NULL))
);

CREATE INDEX IF NOT EXISTS job_tasks_runnable ON job_tasks (available_at,id)
    WHERE status IN ('pending','retry_wait');
CREATE INDEX IF NOT EXISTS job_tasks_expiring ON job_tasks (lease_expires_at)
    WHERE status = 'running';

CREATE OR REPLACE VIEW v_daily_workflow AS
SELECT d.run_date,
    CASE
      WHEN count(t.id) = 0 THEN 'pending'
      WHEN count(*) FILTER (WHERE t.status IN ('pending','running','retry_wait')) > 0 THEN 'running'
      WHEN count(*) FILTER (WHERE t.status = 'blocked') > 0 THEN 'partial_completed'
      ELSE 'completed'
    END AS status,
    count(t.id)::int AS total,
    count(*) FILTER (WHERE t.status IN ('completed','skipped'))::int AS finished,
    count(*) FILTER (WHERE t.status = 'retry_wait')::int AS retrying,
    count(*) FILTER (WHERE t.status = 'blocked')::int AS blocked,
    min(t.available_at) FILTER (WHERE t.status IN ('pending','retry_wait')) AS next_available_at,
    max(t.updated_at) AS last_activity_at,
    coalesce(sum((t.result->'summary'->>'inserted')::int),0)::int AS inserted,
    coalesce(sum((t.result->'summary'->>'updated')::int),0)::int AS updated,
    count(*) FILTER (WHERE t.kind = 'search' AND t.status = 'completed')::int AS searches_completed,
    count(*) FILTER (WHERE t.kind = 'search')::int AS searches_total,
    count(*) FILTER (WHERE t.kind = 'candidate' AND t.status IN ('completed','skipped'))::int AS candidates_finished,
    count(*) FILTER (WHERE t.kind = 'candidate')::int AS candidates_total,
    count(*) FILTER (WHERE t.kind = 'existing' AND t.status IN ('completed','skipped'))::int AS existing_finished,
    count(*) FILTER (WHERE t.kind = 'existing')::int AS existing_total
FROM daily_runs d LEFT JOIN job_tasks t USING (run_date)
GROUP BY d.run_date;

CREATE OR REPLACE VIEW v_workflow_backlog AS
SELECT count(*) FILTER (WHERE status IN ('pending','running','retry_wait'))::int AS unfinished,
    count(*) FILTER (WHERE status='blocked')::int AS blocked
FROM job_tasks WHERE run_date < (now() AT TIME ZONE 'Asia/Seoul')::date;

CREATE OR REPLACE VIEW v_workflow_failures AS
SELECT last_error AS reason, count(*)::int AS count
FROM job_tasks WHERE status='blocked' AND run_date = (now() AT TIME ZONE 'Asia/Seoul')::date
GROUP BY last_error;

DO $roles$
DECLARE
    role_name text;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['plog_prod_automation','plog_preview_automation'] LOOP
        IF to_regrole(role_name) IS NOT NULL THEN
            EXECUTE format('GRANT SELECT, INSERT ON daily_runs TO %I', role_name);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE ON job_tasks TO %I', role_name);
            EXECUTE format('GRANT SELECT ON v_daily_workflow, v_workflow_backlog, v_workflow_failures TO %I', role_name);
        END IF;
    END LOOP;
    FOREACH role_name IN ARRAY ARRAY['plog_prod_manager','plog_preview_manager'] LOOP
        IF to_regrole(role_name) IS NOT NULL THEN
            EXECUTE format('GRANT SELECT ON v_daily_workflow, v_workflow_backlog, v_workflow_failures TO %I', role_name);
        END IF;
    END LOOP;
END
$roles$;

COMMIT;
