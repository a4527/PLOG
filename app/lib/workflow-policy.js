// Only explicit platform posting IDs are treated as immutable across recruitment rounds.
// Never match on employer/title or discard arbitrary query parameters.
export function sourceIdentity(raw) {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  let id;
  if (/^(?:www\.|m\.)?jobkorea\.co\.kr$/.test(host) &&
      (id = path.match(/^\/Recruit\/GI_Read\/([0-9]+)\/?$/i)?.[1])) return {key:'jobkorea:'+id, stable:true};
  if (/^(?:www\.|m\.)?saramin\.co\.kr$/.test(host) &&
      /^\/(?:zf_user\/jobs\/(?:view|relay\/view)|job-search\/view)\/?$/i.test(path) &&
      /^[0-9]+$/.test(id = url.searchParams.get('rec_idx') ?? '')) return {key:'saramin:'+id, stable:true};
  if (/^(?:www\.)?amazon\.jobs$/.test(host) &&
      (id = path.match(/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?jobs\/([0-9]+)(?:\/|$)/i)?.[1])) return {key:'amazon:'+id, stable:true};
  if (/^(?:www\.)?wanted\.co\.kr$/.test(host) &&
      (id = path.match(/^\/wd\/([0-9]+)\/?$/)?.[1])) return {key:'wanted:'+id, stable:true};
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return {key:url.href, stable:false};
}

export const sourceKey = raw => sourceIdentity(raw).key;

export function verifiedSourceKeys(rows) {
  const keys = new Set();
  for (const row of rows) {
    try {
      const {key,stable} = sourceIdentity(row.url);
      // A generic corporate URL may be reused for a subsequent hiring round.
      if (stable || row.effective_status !== 'closed') keys.add(key);
    } catch { /* An invalid historical source is not evidence of duplication. */ }
  }
  return keys;
}

const rank = row => row.status === 'running' ? 0 : row.prepared ? 1 :
  row.status === 'pending' ? 2 : row.status === 'retry_wait' ? 3 : 4;

export function redundantCandidates(rows, verified) {
  const kept = new Map();
  const redundant = [];
  for (const row of [...rows].sort((a,b) => rank(a)-rank(b) ||
    (BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0))) {
    let key;
    try { key = sourceKey(row.target_url); } catch { continue; }
    if (row.status === 'running') {
      kept.set(key,row.id); // Never cancel an unexpired lease.
      continue;
    }
    if (verified.has(key)) redundant.push({id:row.id,reason:'already_verified_source'});
    else if (kept.has(key)) redundant.push({id:row.id,reason:'duplicate_candidate',keptTaskId:String(kept.get(key))});
    else kept.set(key,row.id);
  }
  return redundant;
}

export function isStatusOnly(job) {
  return Object.keys(job).every(key =>
    ['jobId','deadline','recruitmentStatus','verificationStatus','sources'].includes(key)) &&
    (job.recruitmentStatus === 'open' || job.recruitmentStatus === 'closed' || Boolean(job.deadline));
}
