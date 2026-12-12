import { readFile, writeFile } from 'node:fs/promises';
import { roleCategory, dutyCategories, normalizeTech, technologyCategory } from '../lib/job-taxonomy.js';

const [snapshotPath, outputPath] = process.argv.slice(2);
if (!snapshotPath || !outputPath) {
  throw new Error('Usage: node app/scripts/prepare-notion-import.mjs <snapshot.json> <new-output.json>');
}

const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'));
const sql = await readFile(new URL('../db/import-notion.sql', import.meta.url), 'utf8');

function pageId(url) {
  const id = new URL(url).pathname.split('/').at(-1).replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error('Invalid Notion page ID');
  return id.toLowerCase();
}

function values(row, key) {
  const value = row[key];
  const list = typeof value === 'string' ? JSON.parse(value || '[]') : (value ?? []);
  if (!Array.isArray(list) || list.some(item => typeof item !== 'string')) {
    throw new Error('Invalid list property: ' + key);
  }
  return [...new Set(list.map(item => item.trim()).filter(Boolean))];
}

function dates(row, name, preferEnd = false) {
  const start = row['date:' + name + ':start'];
  const end = row['date:' + name + ':end'];
  const value = (preferEnd ? end || start : start) || null;
  if (value === null || /^\d{4}-\d{2}-\d{2}$/.test(value)) return [value, null];
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) throw new Error('Invalid date: ' + name);
  return [null, /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : value + '+09:00'];
}

const clean = value => typeof value === 'string' ? value.trim() || null : null;
const normalized = value => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const checkbox = value => value === '__YES__' ? true : value === '__NO__' ? false : null;

function sourceUrl(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

const jobs = [];
const applications = [];
const applicationIdsByUrl = new Map();
let invalidSourceCount = 0;

for (const row of snapshot.jobs) {
  const notionId = pageId(row.url);
  const company = clean(row['기업명']);
  const role = clean(row['직무']);
  const experience = clean(row['경력 조건']);
  let type = null;
  if (experience?.includes('신입·경력')) type = 'mixed';
  else if (experience?.includes('신입')) type = 'entry';
  else if (/^\d+년 이상$/.test(experience ?? '')) type = 'experienced';

  const [deadlineDate, deadlineAt] = dates(row, '마감일', true);
  const [verifiedOn, verifiedAt] = dates(row, '마지막 확인일');
  const [appliedOn, appliedAt] = dates(row, '지원 날짜');
  const status = { '모집 중': 'open', 마감: 'closed' }[row['모집 상태']] ?? 'unknown';

  const sources = new Map();
  const verified = row['검증 상태'] === '원문 확인';
  for (const property of ['userDefined:URL', '채용 공고']) {
    const url = clean(row[property]);
    if (!url) continue;
    const key = sourceUrl(url);
    if (!key) {
      invalidSourceCount++;
      continue;
    }
    if (!sources.has(key)) {
      const primary = property === 'userDefined:URL';
      sources.set(key, {
        url, normalized_url: key, platform: primary ? clean(row['채용플랫폼']) : null,
        verified_at: primary && verified ? verifiedAt : null,
      });
    }
  }

  const competency = new Map();
  for (const [field, priority] of [['필수 역량', 3], ['우대 역량', 2], ['기타 언급', 1]]) {
    for (const name of values(row, field)) {
      const key = normalized(name);
      if (!competency.has(key)) competency.set(key, { name, key, priority });
    }
  }
  const technology = new Map();
  for (const tag of values(row, '기술 스택')) {
    const name = normalizeTech(tag);
    const key = normalized(name);
    if (!technology.has(key)) technology.set(key, { name, key, category: technologyCategory(name) });
  }

  jobs.push({
    notion_id: notionId, company, company_key: company && normalized(company),
    title: clean(row['이름']), role, role_category: role ? roleCategory(role) : null,
    location: clean(row['근무지']), recruitment_method: clean(row['채용 방식']),
    experience, experience_type: type, entry_eligible: checkbox(row['신입 가능']) || (type === 'experienced' ? false : null),
    status, verification: verified ? 'verified' : 'unknown', deadline_date: deadlineDate,
    deadline_at: deadlineAt, verified_on: verifiedOn, verified_at: verifiedAt,
    created_at: row['생성일'], sources: [...sources.values()],
    competencies: [...competency.values()], technologies: [...technology.values()],
    responsibilities: values(row, '담당 업무').map(name => ({ name, category: dutyCategories([name])[0] })),
    talents: values(row, '인재상 키워드'),
  });

  const notes = clean(snapshot.bodies[notionId]);
  const attachments = values(row, '제출한 서류');
  const interested = checkbox(row['관심 공고']);
  if (row['지원 상태'] || row['진행 단계'] || row['진행 상태'] !== '대기중' && row['진행 상태'] ||
      appliedOn || appliedAt || interested || notes || attachments.length || row['준비물'] || row['지원 적합도']) {
    applications.push({
      notion_id: notionId, job_notion_id: notionId, company, source_url: null,
      status: clean(row['지원 상태']) ?? (row['진행 상태'] === '대기중' ? null : clean(row['진행 상태'])),
      stage: clean(row['진행 단계']), notes, applied_on: appliedOn, applied_at: appliedAt, interested,
      metadata: {
        progress: row['진행 상태'] ?? null, suitability: row['지원 적합도'] ?? null,
        preparation: values(row, '준비물'), attachments, end: dates(row, '종료 날짜', true),
      },
    });
  }
}

for (const row of snapshot.applications) {
  const notionId = pageId(row.url);
  const originalUrl = clean(row['공고 링크']);
  const normalizedUrl = sourceUrl(originalUrl);
  const candidates = normalizedUrl ? jobs.filter(job => job.sources.some(source => source.normalized_url === normalizedUrl)) : [];
  applications.push({
    notion_id: notionId, job_notion_id: candidates.length === 1 ? candidates[0].notion_id : null,
    company: clean(row['기업']), source_url: originalUrl, status: clean(row['현황']),
    notes: clean(snapshot.bodies[notionId]), metadata: {
      affiliation: row['소속'] ?? null, roles: values(row, '지원 직무'),
      periods: values(row, '시기'), attachments: values(row, '자소서 파일'),
    },
  });
  applicationIdsByUrl.set(notionId, notionId);
}

const events = snapshot.events.map(row => {
  const notionId = pageId(row.url);
  const [scheduledOn, scheduledAt] = dates(row, '데드라인');
  const [endsOn, endsAt] = row['date:데드라인:end'] ? dates(row, '데드라인', true) : [null, null];
  const relations = values(row, '관련 프로젝트').map(url => {
    const id = pageId(url);
    if (!applicationIdsByUrl.has(id)) throw new Error('Missing related application: ' + id);
    return id;
  });
  return { notion_id: notionId, name: clean(row['일정']), completed: checkbox(row['완료여부']),
    scheduled_on: scheduledOn, scheduled_at: scheduledAt, ends_on: endsOn, ends_at: endsAt,
    notes: clean(snapshot.bodies[notionId]), relations };
});

const payload = { jobs, applications, events };
if (jobs.some(job => !job.title) || events.some(event => !event.name)) {
  throw new Error('Missing title in Notion snapshot');
}
const encoded = Buffer.from(JSON.stringify(payload)).toString('base64');
const statements = sql.replace('__NOTION_PAYLOAD_BASE64__', encoded)
  .trim().split(/;\s*(?:\n|$)/).map(statement => statement.trim()).filter(Boolean);
await writeFile(outputPath, JSON.stringify(statements), { mode: 0o600, flag: 'wx' });
console.log(JSON.stringify({
  jobs: jobs.length, companies: new Set(jobs.map(job => job.company_key).filter(Boolean)).size,
  withoutCompany: jobs.filter(job => !job.company).length,
  verified: jobs.filter(job => job.verification === 'verified').length,
  applicationRows: applications.length, standaloneApplications: applications.filter(app => !app.job_notion_id).length,
  appointmentRows: events.length, appointmentLinks: events.reduce((n, event) => n + event.relations.length, 0),
  notes: [...applications, ...events].filter(row => row.notes).length, invalidSourceCount,
}));
