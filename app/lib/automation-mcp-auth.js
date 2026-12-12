import { createRemoteJWKSet, jwtVerify } from 'jose';

const keySets = new Map();

export function mcpSettings(env = process.env) {
  const { PLOG_MCP_AUTH_ISSUER: issuer, PLOG_MCP_USER_ID: subject } = env;
  const previewResource = env.VERCEL_ENV === 'preview' && env.VERCEL_BRANCH_URL ?
    `https://${env.VERCEL_BRANCH_URL}/mcp` : null;
  const resource = env.PLOG_MCP_RESOURCE ?? previewResource;
  if (!issuer || !resource) return null;
  const issuerUrl = URL.parse(issuer);
  const resourceUrl = URL.parse(resource);
  if (issuerUrl?.protocol !== 'https:' || !issuerUrl.hostname.endsWith('.neon.tech') ||
      resourceUrl?.protocol !== 'https:' || resourceUrl.pathname !== '/mcp' ||
      [issuerUrl, resourceUrl].some(url => url.username || url.password || url.search || url.hash) ||
      issuer.endsWith('/')) return null;

  return {
    issuer, resource, subject,
    writesEnabled: env.PLOG_MCP_WRITES_ENABLED === 'true',
    metadata: new URL('/.well-known/oauth-protected-resource/mcp', resource).href,
  };
}

export async function verifyMcpBearer(header, settings, keyResolver) {
  if (!settings?.subject || typeof header !== 'string' || header.length > 8192 ||
      !/^Bearer [^\s]+$/.test(header)) return false;

  if (!keyResolver) {
    if (!keySets.has(settings.issuer)) {
      keySets.set(settings.issuer, createRemoteJWKSet(new URL(settings.issuer + '/.well-known/jwks.json')));
    }
    keyResolver = keySets.get(settings.issuer);
  }
  try {
    const { payload } = await jwtVerify(header.slice(7), keyResolver, {
      algorithms: ['EdDSA'],
      issuer: settings.issuer,
      audience: settings.resource,
      subject: settings.subject,
      requiredClaims: ['exp', 'iat', 'scope'],
    });
    return typeof payload.scope === 'string' && payload.scope.split(/\s+/).includes('openid');
  } catch {
    return false;
  }
}
