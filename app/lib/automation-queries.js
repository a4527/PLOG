export async function readAutomationQueue(db, filters) {
  const limit = filters.limit ?? 30;
  const { rows } = await db.query(`
    SELECT j.id::text AS "jobId", c.name AS "companyName", j.title, j.role_name AS "roleName",
        p.recruitment_round AS "recruitmentRound", j.effective_status AS "recruitmentStatus",
        j.verification_status AS "verificationStatus", j.last_verified_at AS "lastVerifiedAt",
        j.last_verified_on AS "lastVerifiedOn", p.deadline_date AS "deadlineDate", p.deadline_at AS "deadlineAt",
        coalesce((SELECT jsonb_agg(jsonb_build_object(
            'platform',s.platform,'externalId',s.external_id,'url',s.source_url,'verifiedAt',s.verified_at
        ) ORDER BY s.id) FROM job_sources s WHERE s.job_id=j.id),'[]'::jsonb) AS sources
    FROM v_jobs j JOIN companies c ON c.id=j.company_id JOIN job_postings p ON p.id=j.id
    WHERE j.role_name IS NOT NULL AND j.id > $1
        AND ($2::text IS NULL OR j.effective_status=$2)
        AND ($3::timestamptz IS NULL OR coalesce(j.last_verified_at,
            j.last_verified_on::timestamp AT TIME ZONE 'Asia/Seoul','-infinity') < $3)
    ORDER BY j.id LIMIT $4`,[filters.after??'0',filters.status??null,filters.verifiedBefore??null,limit+1]);
  const jobs = rows.slice(0,limit);
  return { jobs, nextCursor: rows.length > limit ? jobs.at(-1).jobId : null };
}

export async function readAutomationRun(db, runId) {
  const { rows: [run] } = await db.query('SELECT result FROM ingestion_runs WHERE run_id=$1', [runId]);
  return run?.result;
}
