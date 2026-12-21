import { randomUUID } from 'node:crypto';
import { ingestInTransaction } from './automation-ingestion.js';
import { jobWriteLock } from './job-write-lock.js';
import { sourceKey, verifiedSourceKeys, redundantCandidates, isStatusOnly } from './workflow-policy.js';

const today = "(now() AT TIME ZONE 'Asia/Seoul')::date";
const retry = `status = CASE WHEN retries >= 3 THEN 'blocked' ELSE 'retry_wait' END,
  available_at = now() + (ARRAY[15,30,60,60])[least(retries,3)+1] * interval '1 minute',
  retries = least(retries + 1, 3), lease_token = NULL, lease_expires_at = NULL, updated_at = now()`;

async function transaction(db, work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Status is already derived from the stored KST deadline in v_jobs. Only
// verified open/unknown postings without a deadline need a periodic source check.
const statusTarget = `j.verification_status='verified' AND j.role_name IS NOT NULL
  AND j.effective_status IN ('open','unknown') AND j.deadline_at IS NULL
  AND j.deadline_date IS NULL AND NOT j.deadline_is_manual`;

async function knownSources(client) {
  const {rows} = await client.query(`SELECT s.source_url AS url,j.effective_status
    FROM job_sources s JOIN v_jobs j ON j.id=s.job_id
    WHERE j.verification_status='verified' AND s.source_url ~* '^https?://'`);
  return verifiedSourceKeys(rows);
}

const unresolved = "('pending','retry_wait','blocked','running')";

async function reconcileQueue(client) {
  // Retain old errors and prepared requests; skip only redundant work, not postings.
  await client.query(`UPDATE job_tasks t SET status='skipped',
    result=coalesce(t.result,'{}'::jsonb) || jsonb_build_object(
      'reason',CASE WHEN kind='search' THEN 'superseded_search' ELSE 'deadline_policy' END,
      'priorStatus',status,'priorError',last_error),
    updated_at=now()
    WHERE status IN ('pending','retry_wait','blocked') AND (
      (kind='search' AND run_date < ${today}) OR
      (kind='existing' AND (dedup_key NOT LIKE 'status:%' OR NOT EXISTS (
        SELECT FROM v_jobs j WHERE j.id=t.job_id AND ${statusTarget}
      )))
    )`);
  const known = await knownSources(client);
  const {rows} = await client.query(`SELECT id,target_url,status,prepared IS NOT NULL AS prepared
    FROM job_tasks WHERE kind='candidate' AND status IN ${unresolved}`);
  for (const item of redundantCandidates(rows,known)) {
    await client.query(`UPDATE job_tasks SET status='skipped',
      result=coalesce(result,'{}'::jsonb) || $2::jsonb ||
        jsonb_build_object('priorStatus',status,'priorError',last_error),updated_at=now()
      WHERE id=$1 AND status IN ('pending','retry_wait','blocked')`,[item.id,JSON.stringify(item)]);
  }
}

export async function claimWorkflowTask(db) {
  return transaction(db, async client => {
    // Use the same lock/order as persist and source ingestion, so reconciliation
    // and candidate creation cannot race with another workflow writer.
    await client.query(jobWriteLock);
    await client.query(`INSERT INTO daily_runs (run_date) VALUES (${today})
      ON CONFLICT DO NOTHING`);
    await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,available_at)
      SELECT ${today}, 'search', hour::text, (${today} + make_time(hour,0,0)) AT TIME ZONE 'Asia/Seoul'
      FROM unnest(ARRAY[8,13,19]) AS hour ON CONFLICT DO NOTHING`);
    await client.query(`UPDATE job_tasks SET ${retry}, last_error='lease_expired'
      WHERE status='running' AND lease_expires_at <= clock_timestamp()`);
    await reconcileQueue(client);
    await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,job_id)
      SELECT ${today}, 'existing', 'status:' || j.id::text, j.id FROM v_jobs j
      WHERE ${statusTarget}
        AND (j.last_verified_at IS NULL OR j.last_verified_at < now()-interval '7 days')
        AND NOT EXISTS (SELECT FROM job_tasks active WHERE active.kind='existing' AND active.job_id=j.id
          AND (active.status IN ('pending','running','retry_wait') OR
            (active.dedup_key LIKE 'status:%' AND active.run_date > ${today}-7)))
      ON CONFLICT DO NOTHING`);
    // A new weekly check replaces an earlier exhausted attempt, retaining its error.
    await client.query(`UPDATE job_tasks old SET status='skipped',
      result=coalesce(old.result,'{}'::jsonb) || jsonb_build_object(
        'reason','superseded_status_check','priorStatus',old.status,'priorError',old.last_error),
      updated_at=now()
      WHERE old.kind='existing' AND old.status='blocked' AND old.dedup_key LIKE 'status:%'
        AND EXISTS (SELECT FROM job_tasks newer WHERE newer.kind='existing'
          AND newer.job_id=old.job_id AND newer.dedup_key LIKE 'status:%'
          AND newer.run_date>old.run_date)`);
    const { rows:[task] } = await client.query(`
      WITH candidate AS (
        SELECT id FROM job_tasks WHERE status IN ('pending','retry_wait') AND available_at <= now()
        ORDER BY CASE WHEN kind='search' THEN 0 WHEN kind='candidate' THEN 1 ELSE 2 END,
          available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE job_tasks t SET status='running', lease_token=$1, lease_expires_at=clock_timestamp()+interval '12 minutes',
        prepared=CASE WHEN prepared_on=${today} THEN prepared END,
        prepared_on=CASE WHEN prepared_on=${today} THEN prepared_on END, updated_at=now()
      FROM candidate WHERE t.id=candidate.id
      RETURNING t.id::text AS "taskId", t.kind, t.lease_token AS "leaseToken", t.lease_expires_at AS "leaseExpiresAt",
        t.job_id::text AS "jobId", t.target_url AS "targetUrl", t.dedup_key AS "targetKey", t.prepared,
        to_char(t.run_date,'YYYY-MM-DD') AS "runDate"`, [randomUUID()]);
    if (task?.jobId) {
      const {rows} = await client.query('SELECT source_url AS url FROM job_sources WHERE job_id=$1 ORDER BY id LIMIT 10', [task.jobId]);
      task.sources = rows;
    }
    return {task:task ?? null};
  });
}

async function leased(client, {taskId,leaseToken}) {
  const {rows:[task]} = await client.query(`SELECT *, run_date::text AS workflow_day, prepared_on = ${today} AS prepared_today,
      extract(epoch FROM (${today}::timestamp AT TIME ZONE 'Asia/Seoul')) * 1000 AS verification_floor
    FROM job_tasks WHERE id=$1 AND lease_token=$2 AND status='running'
      AND lease_expires_at > clock_timestamp() FOR UPDATE`, [taskId,leaseToken]);
  return task;
}

async function finish(client, id, status, result, error = null) {
  await client.query(`UPDATE job_tasks SET status=$2,result=$3, last_error=$4,
    lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE id=$1`, [id,status,result,error]);
}

export async function checkpointWorkflow(db, input) {
  return transaction(db, async client => {
    await client.query(jobWriteLock);
    const task = await leased(client,input);
    if (!task) return null;
    if (input.action === 'retry') {
      const {rows:[result]} = await client.query(`UPDATE job_tasks SET ${retry}, last_error=$2 WHERE id=$1
        RETURNING status,available_at AS "nextAvailableAt"`, [task.id,input.reason]);
      return result;
    }
    if (input.action === 'search' || input.action === 'finish_search') {
      const done = input.action === 'finish_search';
      if (task.kind !== 'search') return null;
      const known = await knownSources(client);
      const {rows} = await client.query(`SELECT id,target_url,status,updated_at < now()-interval '7 days' AS cooled
        FROM job_tasks WHERE kind='candidate'
        AND (status IN ${unresolved} OR run_date=$1)`,[task.workflow_day]);
      const seen = new Set();
      const cooled = new Map();
      for (const row of rows) {
        try {
          const key = sourceKey(row.target_url);
          if (row.status === 'blocked' && row.cooled) {
            const previous = cooled.get(key) ?? [];
            previous.push(row.id);
            cooled.set(key,previous);
          } else seen.add(key);
        } catch { /* legacy invalid URL */ }
      }
      let added = 0, duplicates = 0;
      for (const url of input.urls) {
        const key = sourceKey(url);
        if (known.has(key) || seen.has(key)) { duplicates++; continue; }
        const result = await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,target_url)
          VALUES ($1,'candidate',$2,$3) ON CONFLICT DO NOTHING`, [task.workflow_day,key,url]);
        seen.add(key);
        added += result.rowCount;
        if (result.rowCount && cooled.has(key)) {
          await client.query(`UPDATE job_tasks SET status='skipped',
            result=coalesce(result,'{}'::jsonb) || jsonb_build_object(
              'reason','rediscovered_after_cooldown','priorStatus',status,'priorError',last_error),
            updated_at=now() WHERE id=ANY($1::bigint[]) AND status='blocked'`,[cooled.get(key)]);
        }
      }
      if (done) await finish(client,task.id,'completed',{evidence:input.evidence});
      return {status:done ? 'completed' : 'running', added, duplicates};
    }
    if (task.kind === 'search') return null;
    if (task.prepared) return input.action === 'prepare' && task.prepared_today
      ? {status:'prepared',runId:task.prepared.runId,alreadyPrepared:true} : null;
    if (input.action === 'skip') {
      await finish(client,task.id,'skipped',{reason:input.reason,evidence:input.evidence});
      return {status:'skipped'};
    }
    const job = input.job;
    if (task.kind === 'existing' && task.dedup_key.startsWith('status:')) {
      if (!isStatusOnly(job)) return null;
      const {rows} = await client.query('SELECT source_url AS url FROM job_sources WHERE job_id=$1',[task.job_id]);
      const keys = new Set();
      for (const row of rows) {
        try { keys.add(sourceKey(row.url)); } catch { /* invalid historical URL */ }
      }
      if (!(job.sources ?? []).some(s => keys.has(sourceKey(s.url)) && s.verifiedAt)) return null;
    }

    const compatibleId = !task.job_id || !job.jobId || job.jobId === String(task.job_id);
    const now = Date.now();
    const sources = job.sources ?? [];
    const verifiedSources = sources.filter(source => {
      const instant = Date.parse(source.verifiedAt);
      return instant >= Number(task.verification_floor) && instant <= now + 300000;
    });
    if (!compatibleId || job.verificationStatus !== 'verified' || !verifiedSources.length ||
        sources.some(source => source.verifiedAt && !verifiedSources.includes(source)) ||
        (task.target_url && !verifiedSources.some(source => sourceKey(source.url) === sourceKey(task.target_url)))) return null;
    const runId = 'workflow-'+randomUUID();
    const prepared = {schemaVersion:'1.0',runId,jobs:[task.job_id ? {...job,jobId:String(task.job_id)} : job]};
    await client.query(`UPDATE job_tasks SET prepared=$2,prepared_on=${today},updated_at=now() WHERE id=$1`, [task.id,prepared]);
    return {status:'prepared',runId};
  });
}

export async function persistWorkflowTask(db, input) {
  return transaction(db, async client => {
    await client.query(jobWriteLock);
    const task = await leased(client,input);
    if (!task?.prepared) return null;
    if (!task.prepared_today) return null;
    // Both writes commit together. A lost reply leaves the task completed and the runId queryable.
    const result = await ingestInTransaction(client,task.prepared);
    if (!result) throw new Error('Workflow runId conflict');
    const rejected = result.summary.rejected > 0;
    await finish(client,task.id,rejected ? 'blocked' : 'completed',result,rejected ? 'batch_rejected' : null);
    return {status:rejected ? 'blocked' : 'completed',result};
  });
}

