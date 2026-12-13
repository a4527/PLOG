import { createHash } from 'node:crypto';
import { jobSchema } from './automation-contract.js';
import { dutyCategories, normalizeTech, roleCategory, technologyCategory } from './job-taxonomy.js';
import { jobWriteLock } from './job-write-lock.js';

const normalized = value => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

const messages = {
  INVALID_JOB: '공고 필드 또는 URL 형식을 확인해 주세요.',
  IDENTITY_REQUIRED: '신규 공고에는 기업, 제목과 원문 출처가 필요합니다.',
  VERIFICATION_TIME_REQUIRED: '원문 검증 시각을 전달해야 합니다.',
  JOB_NOT_FOUND: '공고 ID를 찾을 수 없습니다.',
  AMBIGUOUS_IDENTITY: '여러 원본 기록이 일치합니다. 확인된 jobId를 지정해 주세요.',
  SOURCE_CONFLICT: '원문 출처와 지정한 jobId가 충돌합니다.',
  INVALID_JOB_CONDITION: '공고 식별자 또는 모집 조건이 기존 데이터와 일치하지 않습니다.',
};

class RejectedJob extends Error {
  constructor(code) {
    super(messages[code]);
    this.code = code;
  }
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

function sourceKey(raw) {
  const url = new URL(raw);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

async function chooseJob(db, job, sources) {
  const evidence = sources.length ? (await db.query(`
    SELECT DISTINCT j.id, j.recruitment_round, incoming.normalized_url
    FROM jsonb_to_recordset($1::jsonb) incoming(platform text, external_id text, normalized_url text)
    JOIN job_sources s ON s.normalized_url = incoming.normalized_url OR (
        incoming.external_id IS NOT NULL AND s.external_id = incoming.external_id
        AND lower(s.platform) = lower(incoming.platform)
    )
    JOIN job_postings j ON j.id = s.job_id`, [JSON.stringify(sources)])).rows : [];
  if (job.jobId) {
    const existing = (await db.query('SELECT id, recruitment_round FROM job_postings WHERE id = $1', [job.jobId])).rows[0];
    if (!existing) throw new RejectedJob('JOB_NOT_FOUND');
    if (job.recruitmentRound && existing.recruitment_round && job.recruitmentRound !== existing.recruitment_round) {
      throw new RejectedJob('INVALID_JOB_CONDITION');
    }
    const conflictingSource = sources.some(source => {
      const matches = evidence.filter(row => row.normalized_url === source.normalized_url);
      return matches.length && !matches.some(row => row.id === existing.id);
    });
    if (conflictingSource) throw new RejectedJob('SOURCE_CONFLICT');
    return existing.id;
  }
  const matchedRows = job.recruitmentRound
    ? evidence.filter(row => row.recruitment_round === job.recruitmentRound)
    : evidence;
  const matching = [...new Map(matchedRows.map(row => [row.id,row])).values()];
  if (matching.length > 1 || (!matching.length && job.recruitmentRound && evidence.some(row => !row.recruitment_round))) {
    throw new RejectedJob('AMBIGUOUS_IDENTITY');
  }
  if (matching.length) return matching[0].id;
  if (job.recruitmentRound && job.companyName && (job.roleName || job.title)) {
    const sameRound = (await db.query(`
      SELECT 1 FROM job_postings j JOIN companies c ON c.id = j.company_id
      WHERE c.normalized_name = $1 AND j.recruitment_round = $2
        AND lower(coalesce(j.role_name, j.title)) = lower($3) LIMIT 1`,
    [normalized(job.companyName), job.recruitmentRound, job.roleName ?? job.title])).rowCount;
    if (sameRound) throw new RejectedJob('AMBIGUOUS_IDENTITY');
  }
  return null;
}

async function appendTags(db, id, job) {
  let touched = 0;
  const competency = new Map();
  for (const [name, priority] of [['required',3], ['preferred',2], ['mentioned',1]]) {
    for (const label of job.competencies?.[name] ?? []) {
      const key = normalized(label);
      if (!competency.has(key)) competency.set(key, { key, label, priority });
    }
  }
  if (competency.size) {
    const payload = JSON.stringify([...competency.values()]);
    await db.query(`
      INSERT INTO competencies (name, normalized_name)
      SELECT label,key FROM jsonb_to_recordset($1::jsonb) AS r(label text,key text) ON CONFLICT DO NOTHING`,[payload]);
    touched += (await db.query(`
      INSERT INTO job_competencies (job_id, competency_id, priority)
      SELECT $1,c.id,r.priority
      FROM jsonb_to_recordset($2::jsonb) AS r(key text,priority smallint)
      JOIN competencies c ON c.normalized_name=r.key
      ON CONFLICT (job_id, competency_id) DO UPDATE SET priority=excluded.priority
      WHERE job_competencies.priority < excluded.priority`,[id,payload])).rowCount;
  }
  const technology = new Map((job.technologies ?? []).map(value => {
    const name = normalizeTech(value);
    const key = normalized(name);
    return [key,{ name,key,category:technologyCategory(name) }];
  }));
  if (technology.size) {
    const payload = JSON.stringify([...technology.values()]);
    await db.query(`
      INSERT INTO technologies (name, normalized_name, category)
      SELECT name,key,category FROM jsonb_to_recordset($1::jsonb) AS r(name text,key text,category text)
      ON CONFLICT DO NOTHING`,[payload]);
    touched += (await db.query(`
      INSERT INTO job_technologies (job_id, technology_id)
      SELECT $1,t.id FROM jsonb_to_recordset($2::jsonb) AS r(key text)
      JOIN technologies t ON t.normalized_name=r.key ON CONFLICT DO NOTHING`,[id,payload])).rowCount;
  }
  const responsibilities = [...new Set(job.responsibilities ?? [])].map(name=>({name,category:dutyCategories([name])[0]}));
  if (responsibilities.length) {
    touched += (await db.query(`
      INSERT INTO job_responsibilities (job_id, name, category)
      SELECT $1,name,category FROM jsonb_to_recordset($2::jsonb) AS r(name text,category text)
      ON CONFLICT DO NOTHING`,[id,JSON.stringify(responsibilities)])).rowCount;
  }
  if (job.talentKeywords?.length) {
    touched += (await db.query(`
      INSERT INTO job_talent_keywords (job_id, name)
      SELECT $1,name FROM unnest($2::text[]) AS r(name) ON CONFLICT DO NOTHING`,[id,job.talentKeywords])).rowCount;
  }
  return touched;
}

async function upsertOne(db, input) {
  const { success, data: job } = jobSchema.safeParse(input);
  if (!success) throw new RejectedJob('INVALID_JOB');

  // Collapse repeated URL evidence within this item before identifying a stored posting.
  const sources = [...new Map((job.sources ?? []).map(s => [sourceKey(s.url), {
    platform:s.platform, external_id:s.externalId ?? null, source_url:s.url,
    normalized_url:sourceKey(s.url), verified_at:s.verifiedAt ? new Date(s.verifiedAt).toISOString() : null,
  }])).values()];
  const verifiedAt = sources.map(s => s.verified_at).filter(Boolean).sort().at(-1);
  if (job.verificationStatus === 'verified' && !verifiedAt) throw new RejectedJob('VERIFICATION_TIME_REQUIRED');
  let id = await chooseJob(db,job,sources);
  const created = id === null;
  if (created && (!job.companyName || !job.title || !sources.length)) throw new RejectedJob('IDENTITY_REQUIRED');
  if (!created && verifiedAt) {
    const { rows:[existing] } = await db.query('SELECT last_verified_at FROM job_postings WHERE id=$1',[id]);
    if (existing.last_verified_at && new Date(verifiedAt) < existing.last_verified_at) return 'unchanged';
  }

  let companyId;
  if (job.companyName) {
    const key = normalized(job.companyName);
    await db.query('INSERT INTO companies (name, normalized_name) VALUES ($1,$2) ON CONFLICT DO NOTHING',[job.companyName,key]);
    companyId = (await db.query('SELECT id FROM companies WHERE normalized_name = $1',[key])).rows[0].id;
  }

  const role = job.roleName ?? (created ? job.title : undefined);
  const fields = {
    company_id:companyId, title:job.title, role_name:role,
    role_category:job.roleCategory || role ? roleCategory(job.roleCategory ?? role) : undefined,
    location:job.location, employment_type:job.employmentType,
    experience_condition:job.experienceCondition, experience_type:job.experienceType,
    entry_eligible:job.entryEligible, starts_on:job.startsOn, recruitment_round:job.recruitmentRound,
    recruitment_status:job.recruitmentStatus === 'unknown' ? undefined : job.recruitmentStatus,
    verification_status:job.verificationStatus === 'verified' ? 'verified' : undefined,
    last_verified_at:verifiedAt,
  };
  if (job.deadline) {
    fields.deadline_date = job.deadline.length === 10 ? job.deadline : null;
    fields.deadline_at = job.deadline.length === 10 ? null : job.deadline;
  }
  const entries = Object.entries(fields).filter(([key,value]) =>
    value != null || (job.deadline && ['deadline_date','deadline_at'].includes(key)));
  const keys = entries.map(([key])=>key);
  const values = entries.map(([,value])=>value);
  const params = keys.map((_,index)=>'$'+(index+1));
  let touched = 0;
  if (created) {
    id = (await db.query(`INSERT INTO job_postings (${keys.join(',')}) VALUES (${params.join(',')}) RETURNING id`,values)).rows[0].id;
  } else if (keys.length) {
    const changes = keys.map((key,index)=>key+' = '+params[index]);
    const differs = keys.map((key,index)=>key+' IS DISTINCT FROM '+params[index]);
    touched += (await db.query(`UPDATE job_postings SET ${changes.join(',')} WHERE id=$${params.length+1}
      AND (${differs.join(' OR ')})`,[...values,id])).rowCount;
  }

  for (const s of sources) {
    touched += (await db.query(`
      INSERT INTO job_sources (job_id, platform, external_id, source_url, normalized_url, verified_at)
      VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (job_id, normalized_url) DO UPDATE SET
        platform = excluded.platform, external_id = coalesce(excluded.external_id, job_sources.external_id),
        verified_at = greatest(excluded.verified_at, job_sources.verified_at)
      WHERE job_sources.platform IS DISTINCT FROM excluded.platform OR
        (excluded.external_id IS NOT NULL AND job_sources.external_id IS DISTINCT FROM excluded.external_id) OR
        (excluded.verified_at IS NOT NULL AND (job_sources.verified_at IS NULL OR excluded.verified_at > job_sources.verified_at))`,
    [id,s.platform,s.external_id,s.source_url,s.normalized_url,s.verified_at])).rowCount;
  }
  touched += await appendTags(db,id,job);
  if (!created && touched) await db.query('UPDATE job_postings SET updated_at=now() WHERE id=$1',[id]);
  return created ? 'inserted' : touched ? 'updated' : 'unchanged';
}

export async function ingest(db, batch) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await ingestInTransaction(client, batch);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function ingestInTransaction(client, batch) {
  const digest = createHash('sha256').update(JSON.stringify(canonical(batch))).digest('hex');
  await client.query(jobWriteLock);
  const prior = (await client.query('SELECT request_sha256, result FROM ingestion_runs WHERE run_id=$1',[batch.runId])).rows[0];
  if (prior) {
    return prior.request_sha256 === digest ? prior.result : null;
  }

  const summary = { received:batch.jobs.length,inserted:0,updated:0,unchanged:0,rejected:0 };
  const errors = [];
  for (const [index,item] of batch.jobs.entries()) {
    await client.query('SAVEPOINT job_item');
    try {
      summary[await upsertOne(client,item)]++;
    } catch (error) {
      const code = error instanceof RejectedJob ? error.code :
        ['23514','22007','22008'].includes(error.code) ? 'INVALID_JOB_CONDITION' : null;
      if (!code) throw error;
      await client.query('ROLLBACK TO SAVEPOINT job_item');
      summary.rejected++;
      errors.push({index,code,message:messages[code]});
    }
    await client.query('RELEASE SAVEPOINT job_item');
  }
  const status = summary.rejected === summary.received ? 'failed' : summary.rejected ? 'partial' : 'succeeded';
  const result = { success:status !== 'failed',status,runId:batch.runId,summary,errors };
  await client.query('INSERT INTO ingestion_runs (run_id,request_sha256,result) VALUES ($1,$2,$3)',
    [batch.runId,digest,JSON.stringify(result)]);
  return result;
}

export async function closeExpired(db) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query(jobWriteLock);
    const result = await client.query(`
      UPDATE job_postings p SET recruitment_status='closed',updated_at=now()
      FROM v_jobs j WHERE p.id=j.id AND p.recruitment_status='open'
        AND j.effective_status='closed' AND NOT j.deadline_is_manual`);
    await client.query('COMMIT');
    return result.rowCount;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
