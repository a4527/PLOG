import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const cookieName = '__Host-plog-session';
const lifetime = 12 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest('hex');

export function sessionHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
}

export function sameOrigin(req) {
  const host = req.headers.host;
  return typeof host === 'string' && req.headers.origin === 'https://' + host;
}

export function passwordMatches(provided, password) {
  if (typeof provided !== 'string' || provided.length > 512) return false;
  return timingSafeEqual(Buffer.from(hash(provided), 'hex'), Buffer.from(hash(password), 'hex'));
}

function sessionHash(req) {
  const session = (req.headers.cookie ?? '').split(';')
    .map(cookie => cookie.trim()).find(cookie => cookie.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  return session && /^[\w-]{43}$/.test(session) ? hash(session) : null;
}

export async function hasSession(db, req) {
  const tokenHash = sessionHash(req);
  if (!tokenHash) return false;
  const { rowCount } = await db.query(
    'SELECT 1 FROM management_sessions WHERE token_hash = $1 AND expires_at > now()',
    [tokenHash],
  );
  return rowCount === 1;
}

export async function acceptLoginAttempt(db, req) {
  // Vercel sets this header. User-supplied forwarding headers are not trusted.
  const client = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
  const key = hash(String(client ?? 'unknown').split(',')[0].trim());
  await db.query('DELETE FROM management_login_windows WHERE expires_at <= now()');
  const { rows: [window] } = await db.query(`
    INSERT INTO management_login_windows (client_key, attempts, expires_at)
    VALUES ($1, 1, now() + interval '1 minute')
    ON CONFLICT (client_key) DO UPDATE SET
      attempts = CASE WHEN management_login_windows.expires_at <= now() THEN 1
                       ELSE least(management_login_windows.attempts + 1, 6) END,
      expires_at = CASE WHEN management_login_windows.expires_at <= now()
                        THEN now() + interval '1 minute' ELSE management_login_windows.expires_at END
    RETURNING attempts`, [key]);
  return window.attempts <= 5;
}

export async function startSession(db, res) {
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM management_sessions WHERE expires_at <= now()');
  await db.query(`
    INSERT INTO management_sessions (token_hash, expires_at)
    VALUES ($1, now() + ($2::int * interval '1 second'))`, [hash(token), lifetime]);
  res.setHeader('Set-Cookie', cookieName + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + lifetime);
}

export async function endSession(db, req, res) {
  const tokenHash = sessionHash(req);
  if (tokenHash) await db.query('DELETE FROM management_sessions WHERE token_hash = $1', [tokenHash]);
  res.setHeader('Set-Cookie', cookieName + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');
}

export function isJsonRequest(req) {
  return /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '');
}
