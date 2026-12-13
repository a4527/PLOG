import { randomUUID } from 'node:crypto';
import { ingestInTransaction } from './automation-ingestion.js';
import { jobWriteLock } from './job-write-lock.js';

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

export async function claimWorkflowTask(db) {
  return transaction(db, async client => {
    // Seed all future rounds and snapshot existing targets before exposing today's queue.
    const day = await client.query(`INSERT INTO daily_runs (run_date) VALUES (${today})
      ON CONFLICT DO NOTHING RETURNING run_date`);
    if (day.rowCount) {
      await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,available_at)
        SELECT ${today}, 'search', hour::text, (${today} + make_time(hour,0,0)) AT TIME ZONE 'Asia/Seoul'
        FROM unnest(ARRAY[8,13,19]) AS hour`);
      await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,job_id)
        SELECT ${today}, 'existing', j.id::text, j.id FROM v_jobs j
        WHERE j.role_name IS NOT NULL AND j.effective_status IN ('open','unknown')
          AND NOT EXISTS (SELECT FROM job_tasks active WHERE active.kind='existing' AND active.job_id=j.id
            AND active.status IN ('pending','running','retry_wait'))`);
    }
    await client.query(`UPDATE job_tasks SET ${retry}, last_error='lease_expired'
      WHERE status='running' AND lease_expires_at <= clock_timestamp()`);
    const { rows:[task] } = await client.query(`
      WITH candidate AS (
        SELECT id FROM job_tasks WHERE status IN ('pending','retry_wait') AND available_at <= now()
        ORDER BY (run_date < ${today} - 1), available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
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

function sourceKey(value) {
  const url = new URL(value);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

export async function checkpointWorkflow(db, input) {
  return transaction(db, async client => {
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
      for (const url of input.urls) {
        await client.query(`INSERT INTO job_tasks (run_date,kind,dedup_key,target_url)
          VALUES ($1,'candidate',$2,$3) ON CONFLICT DO NOTHING`, [task.workflow_day,sourceKey(url),url]);
      }
      if (done) await finish(client,task.id,'completed',{evidence:input.evidence});
      return {status:done ? 'completed' : 'running'};
    }
    if (task.kind === 'search') return null;
    if (task.prepared) return input.action === 'prepare' && task.prepared_today
      ? {status:'prepared',runId:task.prepared.runId,alreadyPrepared:true} : null;
    if (input.action === 'skip') {
      await finish(client,task.id,'skipped',{reason:input.reason,evidence:input.evidence});
      return {status:'skipped'};
    }
    const job = input.job;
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
